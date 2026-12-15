const hour = 3_600_000
const day = hour * 24

export const tokenRanges = {
  '1H': { duration: hour, ttl: 300 },
  '24H': { duration: day, ttl: 300 },
  '7D': { duration: 7 * day, ttl: 900 },
  '30D': { duration: 30 * day, ttl: 1800 },
  '90D': { duration: 90 * day, ttl: 3600 },
}
export type TokenRange = keyof typeof tokenRanges
export type TokenSeries = {
  points: [time: number, usd: number][]
  step: number
  candle?: '5min' | 'hour' | 'day'
}

export function chartQuery(range: TokenRange) {
  const { duration, ttl } = tokenRanges[range]
  // Reuse the 24H coin feed. Pools need finer candles for a one-hour view.
  if (range === '1H') return { ttl, coin: 'days=1', pool: 'minute?aggregate=5&limit=12' }
  const days = duration / day
  const daily = days === 90
  const frame = daily ? 'day' : 'hour'
  return {
    ttl,
    coin: 'days=' + days + (daily ? '&interval=daily' : ''),
    pool: frame + '?limit=' + (daily ? days : days * 24),
  }
}

// CoinGecko samples use milliseconds. Pool candles use seconds and may skip
// inactive periods, so a count limit alone cannot enforce the selected range.
export function tokenSeries(
  rows: unknown,
  range: TokenRange,
  pool: boolean,
  now: number,
): TokenSeries {
  const { duration } = tokenRanges[range]
  const step = range === '90D' ? day : range === '1H' || (range === '24H' && !pool) ? 300_000 : hour
  const samples = new Map<number, number>()
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!Array.isArray(row) || !Number.isFinite(row[0])) continue
      const time = pool ? row[0] * 1000 : row[0]
      const usd = row[pool ? 4 : 1]
      if (
        Number.isSafeInteger(time) &&
        time >= now - duration &&
        time <= now &&
        Number.isFinite(usd) &&
        usd > 0
      )
        samples.set(time, usd)
    }
  }
  return {
    points: [...samples].sort(([a], [b]) => a - b),
    step,
    candle: pool ? (step === day ? 'day' : step === hour ? 'hour' : '5min') : undefined,
  }
}
