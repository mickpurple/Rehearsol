import { USD, type Holdings, type Prices, type Quote } from './tokens.ts'
import type { Session } from './session.ts'

// Keep cost independently of the 150 most recent fills, including fully sold tokens.
type Position = { openingUnits: number; openingCost: number; cost: number; realized: number }
export type Ledger = {
  since: number
  origin: 'budget' | 'copy' | 'snapshot'
  positions: Record<string, Position>
}

export function openLedger(
  holdings: Holdings,
  prices: Prices,
  since: number,
  origin: Ledger['origin'],
  budget?: number,
): Ledger {
  const positions: Ledger['positions'] = {}
  for (const [mint, units] of Object.entries(holdings)) {
    const cost = budget ?? units * prices[mint].usd
    positions[mint] = { openingUnits: units, openingCost: cost, cost, realized: 0 }
  }
  return { since, origin, positions }
}

// Both legs use the same dollar value. This also accounts for USDC moving off $1.
export function recordFill(
  ledger: Ledger,
  before: Holdings,
  after: Holdings,
  quote: Quote,
  rate: number,
): Ledger {
  if (!(rate > 0) || !Number.isFinite(rate)) throw Error('Refresh the USDC price first.')
  const { input, output, amount, received } = quote
  const dollars = (input === USD ? amount : received) * rate
  const sold = ledger.positions[input]
  const bought = ledger.positions[output] ?? {
    openingUnits: 0,
    openingCost: 0,
    cost: 0,
    realized: 0,
  }
  // A partial sale releases the same fraction of the weighted average cost.
  const remaining = (sold.cost / before[input]) * (after[input] ?? 0)
  return {
    ...ledger,
    positions: {
      ...ledger.positions,
      [input]: {
        ...sold,
        cost: remaining,
        realized: sold.realized + dollars - (sold.cost - remaining),
      },
      [output]: { ...bought, cost: bought.cost + dollars },
    },
  }
}

export function analyze(session: Session, prices: Prices) {
  const ledger = session.ledger
  if (!ledger) return
  const rows = Object.entries(ledger.positions).map(([mint, position]) => {
    const units = session.holdings[mint] ?? 0
    const price = prices[mint]?.usd
    // Closed positions still have realized P&L when the token no longer has a price.
    const value = !units ? 0 : price ? units * price : undefined
    const held = !position.openingUnits ? 0 : price ? position.openingUnits * price : undefined
    const open = value === undefined ? undefined : value - position.cost
    const profit = open === undefined ? undefined : open + position.realized
    const impact =
      held === undefined || profit === undefined
        ? undefined
        : profit - (held - position.openingCost)
    return {
      ...position,
      mint,
      units,
      value,
      open,
      profit,
      impact,
      held,
      average: units ? position.cost / units : undefined,
    }
  })
  const start = rows.reduce((sum, row) => sum + row.openingCost, 0)
  const realized = rows.reduce((sum, row) => sum + row.realized, 0)
  const open = rows.every((row) => row.open !== undefined)
    ? rows.reduce((sum, row) => sum + row.open!, 0)
    : undefined
  const profit = open === undefined ? undefined : open + realized
  const held = rows.every((row) => row.held !== undefined)
    ? rows.reduce((sum, row) => sum + row.held!, 0)
    : undefined
  // Reprice the original basket. Transfers in the watched wallet cannot affect it.
  const impact = held === undefined || profit === undefined ? undefined : start + profit - held
  return {
    rows,
    realized,
    open,
    profit,
    held,
    impact,
    start,
    since: ledger.since,
    origin: ledger.origin,
  }
}
