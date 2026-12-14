import { valueOf } from './portfolio.ts'
import { USD, type Holdings, type Prices, type Quote } from './tokens.ts'
import { compareTrade, tradeMint, type Trade } from './trades.ts'

export const reasons = {
  hold: 'Long-term hold',
  momentum: 'Momentum',
  dip: 'Buying a dip',
  profit: 'Taking profit',
  reduce: 'Reducing exposure',
  experiment: 'Testing an idea',
  explore: 'Just exploring',
}

export type Reason = keyof typeof reasons
export type Intent = { reason?: Reason; note?: string }
export const noteLimit = 140

export function cleanIntent(intent?: Intent): Intent | undefined {
  const note = intent?.note?.trim().slice(0, noteLimit)
  const reason = intent?.reason
  if (!note && !reason) return
  return { ...(reason && { reason }), ...(note && { note }) }
}

// Use the full marked portfolio as the denominator, including any earlier purchases.
export function share(holdings: Holdings, mint: string, prices: Prices) {
  const { total, missing } = valueOf(holdings, prices)
  if (missing || !total || !prices[mint]) return
  return ((holdings[mint] ?? 0) * prices[mint].usd) / total
}

export function entrySnapshot(
  quote: Quote,
  before: Holdings,
  after: Holdings,
  prices: Prices,
  realized?: number,
) {
  const mint = tradeMint(quote)
  const price = prices[mint]
  if (!price || !prices[USD]) return
  return {
    tokenUsd: price.usd,
    usdcUsd: prices[USD].usd,
    time: Math.min(price.time, prices[USD].time),
    change: price.change,
    liquidity: price.liquidity,
    volume: price.volume,
    before: share(before, mint, prices),
    after: share(after, mint, prices),
    realized,
  }
}

const hour = 3_600_000
export const horizons = [
  { label: '1h', delay: hour },
  { label: '24h', delay: 24 * hour },
  { label: '7d', delay: 7 * 24 * hour },
] as const
export type Horizon = (typeof horizons)[number]['label']
export const grace = 5 * 60_000

// Take the first observation within five minutes. Never reconstruct a missed checkpoint.
export function dueCheckpoint(trade: Trade, now: number) {
  if (!trade.filledAt) return
  const age = now - trade.filledAt
  return horizons.find(
    ({ label, delay }) => !trade.checkpoints?.[label] && age >= delay && age < delay + grace,
  )
}

export function markCheckpoints(trades: Trade[], prices: Prices, now: number) {
  let updated = trades
  for (const [index, trade] of trades.entries()) {
    const due = dueCheckpoint(trade, now)
    if (!due) continue
    const target = trade.filledAt! + due.delay
    const inWindow = (mint: string) => prices[mint]?.time >= target && prices[mint].time <= now
    if (!inWindow(trade.input) || !inWindow(trade.output)) continue
    const mark = compareTrade(trade, prices)
    if (!mark) continue
    if (updated === trades) updated = trades.slice()
    updated[index] = { ...trade, checkpoints: { ...trade.checkpoints, [due.label]: mark } }
  }
  return updated
}
