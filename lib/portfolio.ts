import type { Holdings, Prices, Quote } from './tokens'

export const EXPIRES = 20_000
export const PRICE_MAX_AGE = 5 * 60_000

// Drop expired marks before computing totals or saving comparison points.
export function currentPrices(prices: Prices, now: number): Prices {
  const entries = Object.entries(prices)
  const valid = entries.filter(
    ([, price]) => price.usd > 0 && Number.isFinite(price.usd) && now - price.time < PRICE_MAX_AGE,
  )
  return entries.length === valid.length ? prices : Object.fromEntries(valid)
}

// Count missing prices so the UI can avoid showing a partial total.
export function valueOf(balances: Holdings, prices: Prices) {
  let total = 0,
    missing = 0
  for (const [mint, amount] of Object.entries(balances)) {
    if (!amount) continue
    if (!prices[mint]?.usd) missing++
    else total += prices[mint].usd * amount
  }
  return { total, missing }
}

// Only change the virtual balances after all quote checks pass.
export function applyQuote(balances: Holdings, q: Quote, now: number): Holdings {
  if (now - q.time > EXPIRES || now < q.time - 5000)
    throw Error('Quote expired. Get a fresh quote.')
  if (q.input === q.output || ![q.amount, q.received].every((n) => Number.isFinite(n) && n > 0))
    throw Error('Invalid quote.')
  const left = (balances[q.input] || 0) - q.amount
  if (left < -1e-10) throw Error('Insufficient practice balance.')
  const next = { ...balances, [q.output]: (balances[q.output] || 0) + q.received }
  if (left < 1e-10) delete next[q.input]
  else next[q.input] = left
  return next
}
export type Tick = {
  time: number
  practice: number
  held?: number
  wallet?: number
  step?: number
  // Only present on reconstructed chart points.
  estimatedXO?: boolean
}

// Keep the first observation when trimming old points.
export function sample(ticks: Tick[], point: Tick, paired = false) {
  const prev = ticks.at(-1)
  if (
    !paired &&
    prev &&
    point.time - prev.time < 60000 &&
    prev.practice === point.practice &&
    prev.held === point.held &&
    prev.wallet === point.wallet
  )
    return ticks
  const next = [...ticks, point]
  return next.length > 720 ? [next[0], ...next.slice(-719)] : next
}

export function startingUnits(budget: number, usdPrice: number) {
  if (!Number.isFinite(usdPrice) || usdPrice <= 0 || !Number.isFinite(budget) || budget <= 0)
    throw Error('Invalid USDC rate.')
  return Math.floor((budget / usdPrice) * 1e6) / 1e6
}

// Interpolate the recorded observations to fit the chart.
export function chartSamples(values: number[], size: number) {
  if (values.length < 2 || size < 2) return values
  return Array.from({ length: size }, (_, i) => {
    const index = (i * (values.length - 1)) / (size - 1)
    const floor = Math.floor(index)
    return values[floor] + (index - floor) * (values[Math.ceil(index)] - values[floor])
  })
}
