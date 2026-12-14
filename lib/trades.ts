import type { Intent, Horizon, entrySnapshot } from './journal.ts'
import { USD, type Price, type Quote } from './tokens.ts'

// Older sessions only have the quote timestamp.
export type Trade = Quote & {
  filledAt?: number
  intent?: Intent
  entry?: ReturnType<typeof entrySnapshot>
  checkpoints?: Partial<Record<Horizon, NonNullable<ReturnType<typeof compareTrade>>>>
}

export function tradeMint(trade: Quote) {
  return trade.input === USD ? trade.output : trade.input
}

// Keep requests for closed positions bounded to the trades on screen.
export function tradeWindow(history: Trade[], requested: number) {
  const size = 10
  const pages = Math.ceil(history.length / size)
  const page = Math.max(0, Math.min(requested, pages - 1))
  return { page, pages, trades: history.slice(page * size, (page + 1) * size) }
}

// Freeze both quantities at the fill. Later trades never change this comparison.
export function compareTrade(trade: Quote, prices: Record<string, Pick<Price, 'usd' | 'time'>>) {
  const input = prices[trade.input]
  const output = prices[trade.output]
  if (!input || !output) return
  const kept = trade.amount * input.usd
  const received = trade.received * output.usd
  if (![kept, received].every((value) => value > 0 && Number.isFinite(value))) return
  return {
    kept,
    received,
    difference: received - kept,
    time: Math.min(input.time, output.time),
  }
}
