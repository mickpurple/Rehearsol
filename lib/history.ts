import { day, hour, interval, mintLimit, type PricePage } from './history-api.ts'
import { horizons, grace } from './journal.ts'
import { compareTrade } from './trades.ts'
import type { Book, Practice } from './portfolios.ts'
import type { Tick } from './portfolio.ts'
import { core, USD, type Holdings } from './tokens.ts'
import { gap } from './timeline.ts'

export type Snapshot = { time: number; prices: Holdings; step?: number }

function opening(p: Practice) {
  const holdings: Holdings = {}
  for (const [mint, position] of Object.entries(p.ledger?.positions ?? {}))
    if (position.openingUnits) holdings[mint] = position.openingUnits
  return holdings
}

// Exclude searches, watchlists and the live wallet. A sold opening token still
// prices the “If held” comparison, even when no practice owns it today.
export function trackingMints(book: Book) {
  return [
    ...new Set([
      ...book.portfolios.flatMap((p) => (p.pendingUSD ? [USD] : Object.keys(p.holdings))),
      ...book.portfolios.flatMap((p) => Object.keys(opening(p))),
    ]),
  ]
    .slice(0, mintLimit)
    .sort()
}

// Sold legs and journals without chart gaps still need observations. Round
// outward because D1 filters scheduled slots but returns actual observation times.
export function checkpointWindow(book: Book, now: number) {
  let from = Infinity
  let before = 0
  const mints = new Set<string>()
  for (const { trades } of book.portfolios) {
    for (const trade of trades) {
      if (!trade.filledAt) continue
      for (const { label, delay } of horizons) {
        const target = trade.filledAt + delay
        if (trade.checkpoints?.[label] || target > now) continue
        from = Math.min(from, target)
        // Check once more after the last eligible collection slot has closed.
        before = Math.max(before, Math.min(now, target + grace + interval))
        mints.add(trade.input)
        mints.add(trade.output)
      }
    }
  }
  if (!mints.size) return
  return {
    mints: [...mints].sort(),
    from: Math.max(0, Math.floor((from - interval) / hour) * hour),
    before: (Math.floor(before / interval) + 1) * interval,
  }
}

// Avoid scanning days of history for each fill while holding the write lock.
function firstObservation(snapshots: Snapshot[], target: number) {
  let left = 0
  let right = snapshots.length
  while (left < right) {
    const mid = Math.floor((left + right) / 2)
    if (snapshots[mid].time < target) left = mid + 1
    else right = mid
  }
  return left
}

// Recheck the committed fills inside the transaction. Only the paired outcome
// is durable. Snapshots are ordered by observation time in loadHistory.
export function recoverCheckpoints(book: Book, snapshots: Snapshot[], now: number) {
  let changed = false
  const portfolios = book.portfolios.map((p) => {
    let trades = p.trades
    for (const [index, trade] of p.trades.entries()) {
      if (!trade.filledAt) continue
      for (const { label, delay } of horizons) {
        const target = trade.filledAt + delay
        if (trade.checkpoints?.[label] || target > now) continue
        for (let i = firstObservation(snapshots, target); i < snapshots.length; i++) {
          const { time, prices } = snapshots[i]
          if (time >= target + grace || time > now) break
          const mark = compareTrade(trade, {
            [trade.input]: { usd: prices[trade.input], time },
            [trade.output]: { usd: prices[trade.output], time },
          })
          if (!mark) continue
          if (trades === p.trades) trades = trades.slice()
          trades[index] = { ...trade, checkpoints: { ...trades[index].checkpoints, [label]: mark } }
          changed = true
          break
        }
      }
    }
    return trades === p.trades ? p : { ...p, trades }
  })
  return changed ? { ...book, portfolios } : book
}

// Only request chart history across real gaps. Round the window so no trade times are sent.
export function historyWindow(book: Book) {
  let from = Infinity
  let before = 0
  const mints = new Set<string>()
  for (const p of book.portfolios) {
    if (p.pendingUSD) continue
    let firstGap = Infinity
    for (let i = 1; i < p.ticks.length; i++) {
      const left = p.ticks[i - 1].time
      const right = p.ticks[i].time
      if (right - left <= gap) continue
      firstGap = Math.min(firstGap, left)
      from = Math.min(from, left)
      before = Math.max(before, right)
    }
    if (!Number.isFinite(firstGap)) continue
    // Always include the same public core set for linked charts. Never query
    // a mint based on a wallet balance or a Helius response.
    if (p.mirror) for (const token of core) mints.add(token.mint)
    for (const mint of [...Object.keys(p.holdings), ...Object.keys(opening(p))]) mints.add(mint)
    for (const trade of p.trades) {
      if (trade.filledAt && trade.filledAt <= firstGap) continue
      mints.add(trade.input)
      mints.add(trade.output)
    }
  }
  if (!mints.size) return
  return {
    mints: [...mints].sort(),
    from: Math.max(0, Math.floor((from - interval) / hour) * hour),
    before: Math.ceil(before / interval) * interval,
  }
}

export async function loadHistory(
  window: NonNullable<ReturnType<typeof historyWindow>>,
  read: (query: { mints: string[]; from: number; before: number }) => Promise<PricePage>,
  now = Date.now(),
) {
  const snapshots = new Map<number, Snapshot>()
  // Merge chunks by actual observation time, never by their array offsets.
  for (let i = 0; i < window.mints.length; i += mintLimit) {
    const mints = window.mints.slice(i, i + mintLimit)
    let before = window.before
    while (before > window.from) {
      const page = await read({ mints, from: window.from, before })
      for (const [time, values] of page.rows) {
        if (
          !Number.isSafeInteger(time) ||
          time > now ||
          time < window.from ||
          values.length !== mints.length
        )
          continue
        const prices = snapshots.get(time)?.prices ?? {}
        for (const [index, usd] of values.entries())
          if (typeof usd === 'number' && Number.isFinite(usd) && usd > 0) prices[mints[index]] = usd
        const step =
          time < Math.floor(now / day) * day - 90 * day
            ? day
            : time < Math.floor(now / hour) * hour - 7 * day
              ? hour
              : undefined
        snapshots.set(time, { time, prices, step })
      }
      if (!page.before || page.before >= before) break
      before = page.before
    }
  }
  return [...snapshots.values()].sort((a, b) => a.time - b.time)
}

// Only the chart can assume $1 for missing XO Cash. Never add it to shared prices.
const xoCash = 'xoUSDq85Rjsb6SbUwJyreFgeWQvxdkT7R3c3g7s6p5Y'

export function chartTotal(holdings: Holdings, prices: Holdings) {
  let sum = 0
  let estimatedXO = false
  for (const [mint, units] of Object.entries(holdings)) {
    if (!units) continue
    let price = prices[mint]
    if (mint === xoCash && price == null) {
      price = 1
      estimatedXO = true
    }
    if (!(price > 0) || !(units > 0)) return
    sum += units * price
  }
  if (sum > 0 && Number.isFinite(sum)) return { sum, estimatedXO }
}

// Walk backwards from committed balances. Each fill is undone only when a
// snapshot predates it. Do not extrapolate beyond a truncated journal.
export function withHistory(p: Practice, snapshots: Snapshot[]): Practice {
  const { ticks, trades } = p
  if (p.pendingUSD || ticks.length < 2 || !snapshots.length) return p
  // A backwards device clock makes the order of fills ambiguous.
  if (
    ticks.some((tick, i) => i && tick.time < ticks[i - 1].time) ||
    trades.some((trade, i) => i && trade.filledAt! > trades[i - 1].filledAt!)
  )
    return p
  const holdings = { ...p.holdings }
  const held = opening(p)
  const trimmed =
    (p.fillCount ?? trades.length) > trades.length ||
    (p.fillCount === undefined && trades.length === 150)
  const start = Math.max(
    p.since,
    ticks[0].time,
    trimmed ? (trades.at(-1)?.filledAt ?? Infinity) : 0,
  )
  let right = ticks.length - 1
  let fill = 0
  const extra: Tick[] = []
  history: for (let i = snapshots.length - 1; i >= 0; i--) {
    const { time, prices, step } = snapshots[i]
    if (time <= start) break
    while (right > 0 && ticks[right - 1].time >= time) right--
    if (!right || time >= ticks[right].time || ticks[right].time - ticks[right - 1].time <= gap)
      continue

    while (fill < trades.length) {
      const trade = trades[fill]
      if (!trade.filledAt) break history
      if (trade.filledAt <= time) break
      const { input, output, amount, received } = trade
      const units = holdings[output] ?? 0
      const remainder = units - received
      // A full sale can leave floating point dust after undoing partial fills.
      if (Math.abs(remainder) <= Number.EPSILON * Math.max(units, received) * 150)
        delete holdings[output]
      else if (remainder > 0) holdings[output] = remainder
      else break history
      holdings[input] = (holdings[input] ?? 0) + amount
      fill++
    }
    const practice = chartTotal(holdings, prices)
    if (!practice) continue
    const baseline = p.ledger && time >= p.ledger.since ? chartTotal(held, prices) : undefined
    extra.push({
      time,
      practice: practice.sum,
      step,
      held: baseline?.sum,
      estimatedXO: practice.estimatedXO,
    })
  }
  if (!extra.length) return p
  return { ...p, ticks: [...ticks, ...extra].sort((a, b) => a.time - b.time) }
}
