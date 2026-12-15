import type { D1Database } from '@cloudflare/workers-types'
import { day, hour, interval } from '../lib/history-api.ts'
import { core, known } from '../lib/tokens.ts'

type Sample = [number, number]
type Coverage = {
  mint: string
  started: number | null
  observed: number
  repaired: number
  missing: number
  latest: number | null
  attempted: number | null
}

// Inspect the full registry, including mints absent from every snapshot.
// Allow the most recent scheduled run to finish before counting its slot.
export async function coverage(db: D1Database, now: number) {
  const before = Math.floor(now / interval) * interval
  const from = before - day
  const summary = await db
    .prepare(
      'SELECT min(slot) AS first, count(*) AS slots FROM snapshots WHERE slot >= ? AND slot < ?',
    )
    .bind(from, before)
    .first<{ first: number | null; slots: number }>()
  const { results } = await db
    .prepare(
      `
    WITH recent AS MATERIALIZED (
      SELECT slot, prices, observed FROM snapshots WHERE slot >= ? AND slot < ?
    ), marks AS (
      SELECT slot, key AS mint, 0 AS repaired FROM recent, json_each(prices) WHERE value > 0
      UNION ALL
      SELECT c.slot, c.mint, 1 FROM chart_prices c JOIN recent r ON c.slot = r.slot
      WHERE c.sampled <= r.observed AND c.sampled > r.observed - 300000
        AND json_extract(r.prices, '$.' || c.mint) IS NULL
    )
    SELECT m.mint, m.started, m.attempted, max(p.slot) AS latest,
      count(p.slot) - coalesce(sum(p.repaired),0) AS observed,
      coalesce(sum(p.repaired),0) AS repaired,
      (SELECT count(*) FROM recent WHERE slot >= coalesce(m.started,0)) - count(p.slot) AS missing
    FROM registry m LEFT JOIN marks p ON p.mint = m.mint AND p.slot >= coalesce(m.started,0)
    WHERE m.seen >= ? GROUP BY m.mint ORDER BY m.attempted, m.mint
  `,
    )
    .bind(from, before, Math.floor(now / day) - 90)
    .all<Coverage>()
  const slots = summary?.slots ?? 0
  const skipped = summary?.first == null ? null : (before - summary.first) / interval - slots
  return { from, before, slots, skipped, tokens: results }
}

// CoinGecko timestamps candles at the start. A close becomes usable only
// when the entire five-minute candle has elapsed, and only with a trade.
export function closes(rows: number[][]): Sample[] {
  return rows.filter((row) => row[5] > 0).map((row) => [row[0] * 1000 + 300000, row[4]])
}

type ChartData = { prices?: Sample[]; data?: { attributes?: { ohlcv_list?: number[][] } } }
type Read = (path: string) => Promise<ChartData>
async function samples(mint: string, read: Read) {
  const id = known[mint]?.id
  const path = id || 'solana/contract/' + mint
  const chart = await read('coins/' + path + '/market_chart?vs_currency=usd&days=1').catch(
    () => undefined,
  )
  if (chart?.prices?.length) return chart.prices
  const candles = await read(
    'onchain/networks/solana/tokens/' +
      mint +
      '/ohlcv/minute?aggregate=5&limit=300&currency=usd&include_empty_intervals=false',
  )
  return closes(candles.data?.attributes?.ohlcv_list ?? [])
}

// A scheduled run and an operator run share the same per-token cooldown.
export async function recover(db: D1Database, now: number, read: Read) {
  const report = await coverage(db, now)
  const outcomes: { mint: string; added: number; unavailable?: boolean }[] = []
  for (const { mint, missing, started, attempted } of report.tokens) {
    if (outcomes.length >= 4) break
    if (attempted !== null && attempted > now - 6 * hour) continue
    if (!missing || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) continue
    const claim = await db
      .prepare(
        'UPDATE registry SET attempted = ? WHERE mint = ? AND (attempted IS NULL OR attempted <= ?) RETURNING mint',
      )
      .bind(now, mint, now - 6 * hour)
      .first()
    if (!claim) continue
    try {
      const points = await samples(mint, read)
      const sql = importSQL(mint, points, Math.max(started ?? 0, report.from), report.before)
      const result = await db.prepare(sql).run()
      outcomes.push({ mint, added: result.meta.changes })
    } catch {
      outcomes.push({ mint, added: 0, unavailable: true })
    }
  }
  return outcomes
}

// Build an inspectable, idempotent D1 import. Only public, known coins and
// finite numbers may enter the generated SQL. Never use a later price.
export function recoverySQL(symbol: string, prices: [number, number][]) {
  const token = core.find((t) => t.symbol === symbol)
  if (!token) throw Error('Unknown coin')
  return importSQL(token.mint, prices, 0, Number.MAX_SAFE_INTEGER)
}

function importSQL(mint: string, prices: Sample[], from: number, before: number) {
  const samples = prices
    .filter(
      ([time, usd]) => Number.isSafeInteger(time) && time > 0 && Number.isFinite(usd) && usd > 0,
    )
    .sort(([a], [b]) => a - b)
  if (!samples.length || samples.length > 400) throw Error('Expected one day of price samples')
  return `WITH samples(sampled, usd) AS (VALUES
  ${samples.map(([time, usd]) => `(${time}, ${usd})`).join(',\n  ')}
), matches AS (
  SELECT slot, sampled, usd,
         row_number() OVER (PARTITION BY slot ORDER BY sampled DESC) AS rank
  FROM snapshots JOIN samples ON sampled <= observed AND sampled > observed - 300000
  WHERE slot BETWEEN ${Math.max(from, samples[0][0] - interval)} AND ${Math.min(before - 1, samples.at(-1)![0] + 300000)}
    AND json_extract(prices, '$.${mint}') IS NULL
)
INSERT OR IGNORE INTO chart_prices(slot, mint, sampled, usd)
SELECT slot, '${mint}', sampled, usd FROM matches WHERE rank = 1;`
}
