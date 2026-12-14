import type { D1Database } from '@cloudflare/workers-types'
import { day, hour, pageSize, type PricePage } from '../lib/history-api.ts'

const capacity = 1000

// One renewal per UTC day, even if many portfolios hold the same mint.
// The capacity check and inserts run in the same D1 transaction.
export async function register(db: D1Database, mints: string[], now: number) {
  const today = Math.floor(now / day)
  const list = JSON.stringify(mints)
  await db.batch([
    db
      .prepare(
        `UPDATE registry SET seen = ? WHERE seen < ?
      AND mint IN (SELECT value FROM json_each(?))`,
      )
      .bind(today, today, list),
    db
      .prepare(
        `INSERT INTO registry(mint, seen)
      SELECT value, ? FROM json_each(?) WHERE value NOT IN (SELECT mint FROM registry)
      LIMIT max(0, ? - (SELECT count(*) FROM registry))`,
      )
      .bind(today, list, capacity),
  ])
}

export async function activeMints(db: D1Database, now: number) {
  const { results } = await db
    .prepare('SELECT mint FROM registry WHERE seen >= ? ORDER BY mint LIMIT ?')
    .bind(Math.floor(now / day) - 90, capacity)
    .all<{ mint: string }>()
  return results.map((row) => row.mint)
}

export async function compact(db: D1Database, now: number) {
  // Keep the first successful observation in each closed UTC bucket.
  const prune = (cutoff: number, width: number) => {
    const end = Math.floor(cutoff / width) * width
    return db
      .prepare(
        `DELETE FROM snapshots WHERE slot < ? AND slot NOT IN (
      SELECT min(slot) FROM snapshots WHERE slot < ? GROUP BY CAST(slot / ? AS INTEGER)
    )`,
      )
      .bind(end, end, width)
  }
  await db.batch([
    db.prepare('DELETE FROM registry WHERE seen < ?').bind(Math.floor(now / day) - 90),
    prune(now - 7 * day, hour),
    prune(now - 90 * day, day),
  ])
}

export async function history(
  db: D1Database,
  mints: string[],
  from: number,
  before: number,
): Promise<PricePage> {
  // Project just these mints inside D1. No other tokens leave the database.
  const paths = mints.map(() => '?').join(',')
  const projection =
    mints.length === 1 ? 'json_array(json_extract(prices, ?))' : `json_extract(prices, ${paths})`
  const { results } = await db
    .prepare(
      `SELECT slot, observed, ${projection} AS marks
    FROM snapshots WHERE slot >= ? AND slot < ? ORDER BY slot DESC LIMIT ?`,
    )
    .bind(...mints.map((mint) => '$.' + mint), from, before, pageSize + 1)
    .all<{ slot: number; observed: number; marks: string }>()
  const more = results.length > pageSize
  if (more) results.pop()
  return {
    rows: results.map(({ observed, marks }) => [observed, JSON.parse(marks)]),
    before: more ? results.at(-1)!.slot : undefined,
  }
}
