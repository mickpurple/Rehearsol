import { chartTotal, type Snapshot } from './history.ts'
import { day } from './history-api.ts'
import type { Book, Practice } from './portfolios.ts'
import type { Tick } from './portfolio.ts'
import type { Wallet } from './session.ts'
import { gap } from './timeline.ts'
import { known, SOL, type Holdings } from './tokens.ts'

export type WalletChange = { time: number; delta: Holdings; fee?: number }
export type WalletGap = {
  from: number
  to: number
  opening: Holdings
  closing: Holdings
  retryAt?: number
  changes?: WalletChange[]
}

// Allow for RPC latency (18s browser deadline) and second-resolution block times.
export const boundary = 25_000

function complete(wallet: Wallet) {
  return (
    wallet.metadataFailed === false &&
    wallet.omitted === 0 &&
    !wallet.unverified?.length &&
    Number.isSafeInteger(wallet.time) &&
    Object.entries(wallet.holdings).every(
      ([mint, units]) =>
        Number.isFinite(units) &&
        units > 0 &&
        (known[mint] || wallet.tokens.some((t) => t.mint === mint)),
    )
  )
}

// Keep one pair of actual snapshots for every long interruption, shared across
// copies. A USD tick alone cannot establish what a wallet owned.
export function rememberGaps(book: Book, next?: Wallet) {
  const prev = book.wallet
  if (!prev || !next || prev.address !== next.address) return
  if (next.time < prev.time) return
  const saved = book.walletGaps
  if (
    next.time - prev.time <= gap ||
    !complete(prev) ||
    !complete(next) ||
    !book.portfolios.some((p) => p.mirror === next.address && p.since < next.time)
  )
    return saved
  const pair = { from: prev.time, to: next.time, opening: prev.holdings, closing: next.holdings }
  return [...(saved ?? []), pair].filter((g) => g.from >= next.time - 30 * day).slice(-24)
}

// Older releases saved a practice-only tick just before every wallet refresh.
// Collapse only redundant observations in Review, never stored samples or
// tracker slots with genuinely missing prices.
export function walletReviewTicks(ticks: Tick[]) {
  return ticks.filter((tick, i) => {
    const next = ticks[i + 1]
    return (
      tick.wallet !== undefined ||
      tick.estimatedXO !== undefined ||
      next?.wallet === undefined ||
      next.time < tick.time ||
      next.time - tick.time > 18_000 ||
      tick.practice !== next.practice ||
      tick.held !== next.held
    )
  })
}

// A mirrored ledger preserves the actual quantities copied before any practice
// fills. Use the earliest linked copy and stop at the first retained RPC read.
export function olderGap(book: Book, slot: number, now: number): WalletGap | undefined {
  const wallet = book.wallet
  const first = book.walletGaps?.[0]
  if (!wallet || !slot || (first && slot >= first.from)) return
  if (!first && (!complete(wallet) || now - wallet.time > 120_000)) return
  const to = first?.from ?? wallet.time
  if (slot >= to || to > now) return
  const copy = book.portfolios
    .filter(
      (p) =>
        p.mirror === wallet.address &&
        p.ledger?.origin === 'copy' &&
        p.ledger.since === p.since &&
        p.since >= now - 30 * day &&
        p.since < slot,
    )
    .sort((a, b) => a.since - b.since)[0]
  if (!copy?.ledger || to - copy.since <= gap) return
  const opening: Holdings = {}
  for (const [mint, position] of Object.entries(copy.ledger.positions)) {
    const units = position.openingUnits
    if (!Number.isFinite(units) || units < 0) return
    if (units) opening[mint] = units
  }
  if (!Object.keys(opening).length) return
  return { from: copy.since, to, opening, closing: first?.opening ?? wallet.holdings }
}

// Decimal-adjusted provider amounts can accumulate floating point roundoff.
// Scale tolerance per mint so even very small token quantities remain meaningful.
function replay(pair: WalletGap, changes: WalletChange[]) {
  // Undo the newest changes first. Each transaction timestamp labels the
  // balance immediately after it. Verify the inferred opening before display.
  const balances = { ...pair.closing }
  const scale = { ...balances }
  const states = []
  let previous = pair.to
  for (let i = changes.length - 1; i >= 0; i--) {
    const { time, delta } = changes[i]
    if (
      !Number.isSafeInteger(time) ||
      time > previous ||
      time <= pair.from + boundary ||
      time >= pair.to - boundary
    )
      return
    states.push({ time, balances: { ...balances } })
    previous = time
    for (const [mint, amount] of Object.entries(delta)) {
      const value = (balances[mint] ?? 0) - amount
      if (!Number.isFinite(value)) return
      scale[mint] = Math.max(scale[mint] ?? 0, Math.abs(amount), Math.abs(value))
      if (Math.abs(value) <= Number.EPSILON * 64 * scale[mint]) delete balances[mint]
      else if (value < 0) return
      else balances[mint] = value
    }
  }
  for (const mint of new Set([...Object.keys(balances), ...Object.keys(pair.opening)])) {
    const diff = Math.abs((balances[mint] ?? 0) - (pair.opening[mint] ?? 0))
    if (diff > Number.EPSILON * 64 * (scale[mint] ?? 0)) return
  }
  states.push({ time: pair.from, balances: pair.opening })
  return states.reverse()
}

export function verifyChanges(pair: WalletGap, history: WalletChange[]) {
  if (
    history.some(
      (change, i) =>
        !Number.isSafeInteger(change?.time) ||
        (i && change.time < history[i - 1].time) ||
        !change.delta ||
        Object.values(change.delta).some((amount) => !Number.isFinite(amount)),
    )
  )
    return
  const changes = history.filter(
    (c) => c.time >= pair.from - boundary && c.time <= pair.to + boundary,
  )
  // Prefer reported net SOL. Only accept a separate debit for every payer
  // fee when that convention explains the entire gap without a residual.
  const net = changes.map(({ time, delta }) => ({ time, delta }))
  if (replay(pair, net)) return net
  if (!changes.some((c) => c.fee)) return
  const debited = changes.map(({ time, delta, fee }) => ({
    time,
    delta: fee ? { ...delta, [SOL]: (delta[SOL] ?? 0) - fee } : delta,
  }))
  if (replay(pair, debited)) return debited
}

// Claim gaps inside the same serialized transaction used by every tab. A
// failed request or closed tab can be retried on a later Review visit.
export function claimGaps(book: Book, address: string, ends: number[], now: number, firstSlot = 0) {
  if (book.wallet?.address !== address || !book.portfolios.some((p) => p.mirror === address)) return
  const retryAt = now + gap
  const claimed: WalletGap[] = []
  const older = olderGap(book, firstSlot, now)
  const gaps = book.walletGaps ?? []
  const walletGaps = (older && gaps.length < 24 ? [older, ...gaps] : gaps).map((pair) => {
    if (
      (pair !== older && !ends.includes(pair.to)) ||
      pair.changes ||
      (pair.retryAt ?? 0) > now ||
      pair.from < now - 30 * day ||
      pair.to > now
    )
      return pair
    claimed.push(pair)
    return { ...pair, retryAt }
  })
  if (!claimed.length) return
  const query = { address, from: claimed[0].from, to: claimed.at(-1)!.to }
  function finish(latest: Book, changes: WalletChange[]) {
    if (latest.wallet?.address !== address || !latest.portfolios.some((p) => p.mirror === address))
      return latest
    let updated = false
    const result = latest.walletGaps?.map((pair) => {
      if (
        pair.retryAt !== retryAt ||
        !claimed.some((c) => c.from === pair.from && c.to === pair.to)
      )
        return pair
      const verified = verifyChanges(pair, changes)
      if (!verified) return pair
      updated = true
      return { ...pair, changes: verified, retryAt: undefined }
    })
    return updated ? { ...latest, walletGaps: result } : latest
  }
  return { book: { ...book, walletGaps }, query, finish }
}

// Match the same offline intervals as practice recovery, independent of
// whether the practice has enough prices or retained fills at each slot.
export function walletSlots(p: Practice, snapshots: Snapshot[]) {
  const { ticks } = p
  if (!p.mirror || ticks.length < 2 || ticks.some((t, i) => i && t.time < ticks[i - 1].time))
    return []
  let right = 1
  return snapshots.filter(({ time }) => {
    while (right < ticks.length && ticks[right].time < time) right++
    return (
      right < ticks.length &&
      time > p.since &&
      time > ticks[right - 1].time &&
      time < ticks[right].time &&
      ticks[right].time - ticks[right - 1].time > gap
    )
  })
}

export function walletEstimates(p: Practice, gaps: WalletGap[], snapshots: Snapshot[]) {
  const totals = new Map<number, number>()
  if (!p.mirror) return totals
  // Some older refreshes saved a full "If held" mark during a wallet read.
  // It prices the wallet at that exact time only for an identical basket.
  const missing =
    p.ledger?.origin === 'copy'
      ? p.ticks.filter(
          (t) => t.wallet === undefined && t.estimatedXO === undefined && t.held !== undefined,
        )
      : []
  const positions = Object.entries(p.ledger?.positions ?? {}).filter(([, pos]) => pos.openingUnits)
  const matches = (balances: Holdings) =>
    positions.length === Object.keys(balances).length &&
    positions.every(([mint, pos]) => balances[mint] === pos.openingUnits)
  for (const pair of gaps) {
    if (!pair.changes || pair.to <= p.since) continue
    const states = replay(pair, pair.changes)
    if (!states) continue
    let i = 0
    const at = (time: number) => {
      if (time <= Math.max(p.since, pair.from) || time >= pair.to) return
      while (states[i + 1]?.time <= time) i++
      // Do not guess which side of a transaction a near-simultaneous mark saw.
      if ((i && time - states[i].time < 5000) || states[i + 1]?.time - time < 5000) return
      return states[i].balances
    }
    for (const tick of missing) {
      const balances = at(tick.time)
      if (balances && matches(balances)) totals.set(tick.time, tick.held!)
    }
    i = 0
    for (const { time, prices } of snapshots) {
      const holdings = at(time)
      if (!holdings) continue
      const total = Object.keys(holdings).length ? chartTotal(holdings, prices)?.sum : 0
      if (total !== undefined) totals.set(time, total)
    }
  }
  return totals
}
