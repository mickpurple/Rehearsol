const hour = 3_600_000
const day = hour * 24

export const tokenRanges = {
  '24H': { days: 1, ttl: 300 },
  '7D': { days: 7, ttl: 900 },
  '30D': { days: 30, ttl: 1800 },
  '90D': { days: 90, ttl: 3600 },
}
export type TokenRange = keyof typeof tokenRanges
export type TokenSeries = {
  points: [time: number, usd: number][]
  step: number
  candle?: 'hour' | 'day'
}

export function chartQuery(range: TokenRange) {
  const { days, ttl } = tokenRanges[range]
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
  const days = tokenRanges[range].days
  const step = days === 90 ? day : days === 1 && !pool ? 300_000 : hour
  const samples = new Map<number, number>()
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!Array.isArray(row) || !Number.isFinite(row[0])) continue
      const time = pool ? row[0] * 1000 : row[0]
      const usd = row[pool ? 4 : 1]
      if (
        Number.isSafeInteger(time) &&
        time >= now - days * day &&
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
    candle: pool ? (step === day ? 'day' : 'hour') : undefined,
  }
}
