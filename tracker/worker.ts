import type { D1Database, ScheduledController } from '@cloudflare/workers-types'
import { hour, interval, validList, validRange } from '../lib/history-api.ts'
import { core, known } from '../lib/tokens.ts'
import { activeMints, compact, history, register } from './storage.ts'
import { coverage, recover } from './recovery.ts'
import { alternateMarks } from './alternate.ts'

type Env = {
  DB: D1Database
  TRACKER_SECRET: string
  COINGECKO_API_KEY: string
  SOLANA_RPC_URL?: string
}
type Attributes = {
  token_prices?: Record<string, string | null>
  last_trade_timestamp?: Record<string, string>
}

async function coinGecko<T>(path: string, key: string) {
  const res = await fetch('https://pro-api.coingecko.com/api/v3/' + path, {
    headers: { 'x-cg-pro-api-key': key },
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw Error('Price batch failed')
  return (await res.json()) as T
}

async function pricesFor(mints: string[], key: string) {
  const json = await coinGecko<{ data?: { attributes?: Attributes } }>(
    'onchain/simple/networks/solana/token_price/' + mints.join(','),
    key,
  )
  const data = json.data?.attributes
  const now = Date.now()
  const marks: Record<string, number> = {}
  for (const mint of mints) {
    const usd = Number(data?.token_prices?.[mint])
    // CoinGecko can omit trade times. Keep the observation time distinct
    // from an exchange trade time and reject known stale trades.
    const last = data?.last_trade_timestamp?.[mint]
    const age = last == null ? 0 : now - Number(last) * 1000
    if (Number.isFinite(usd) && usd > 0 && age >= 0 && age < 300_000) marks[mint] = usd
  }
  return marks
}

// The onchain feed sometimes returns a null USDC price. Retry all missing
// known coins in one request, without assuming a stablecoin is worth $1.
async function fillMissing(mints: string[], prices: Record<string, number>, key: string) {
  const missing = core.filter((t) => t.id && mints.includes(t.mint) && !prices[t.mint])
  if (!missing.length) return
  const ids = missing.map((t) => t.id).join(',')
  const quotes = await coinGecko<Record<string, { usd: number; last_updated_at: number }>>(
    'simple/price?ids=' + ids + '&vs_currencies=usd&include_last_updated_at=true',
    key,
  )
  const now = Date.now()
  for (const token of missing) {
    const quote = quotes[token.id!]
    if (!Number.isFinite(quote?.usd) || quote.usd <= 0) continue
    const age = now - quote.last_updated_at * 1000
    if (age >= 0 && age < 300_000) prices[token.mint] = quote.usd
  }
}

async function collect(env: Env, scheduled: number) {
  const slot = Math.floor(scheduled / interval) * interval
  const db = env.DB
  if (slot % hour === 0) await compact(db, slot)
  if (!env.COINGECKO_API_KEY) throw Error('Missing tracker price configuration')
  if (await db.prepare('SELECT slot FROM snapshots WHERE slot = ?').bind(slot).first()) return
  const mints = await activeMints(db, slot)
  if (!mints.length) return

  // Isolate failures so one unavailable batch cannot erase other observations.
  const batches = []
  for (let i = 0; i < mints.length; i += 100)
    batches.push(pricesFor(mints.slice(i, i + 100), env.COINGECKO_API_KEY))
  const results = await Promise.allSettled(batches)
  const prices: Record<string, number> = {}
  for (const result of results)
    if (result.status === 'fulfilled') Object.assign(prices, result.value)
  // Keep valid batch results even if the fallback is unavailable.
  let incomplete = results.some((result) => result.status === 'rejected')
  try {
    await fillMissing(mints, prices, env.COINGECKO_API_KEY)
  } catch {
    incomplete = true
  }
  const missing = mints.filter((mint) => !known[mint] && !prices[mint])
  const extra = await alternateMarks(missing, slot, undefined, env.SOLANA_RPC_URL).catch(() => [])
  const observed = Date.now()
  if (Object.keys(prices).length || extra.length)
    await db
      .prepare('INSERT OR IGNORE INTO snapshots(slot, observed, prices) VALUES (?, ?, ?)')
      .bind(slot, observed, JSON.stringify(prices))
      .run()
  for (const mark of extra) {
    if (observed - mark.sampled >= 300000) continue
    await db
      .prepare('INSERT OR IGNORE INTO chart_prices(slot,mint,sampled,usd) VALUES (?,?,?,?)')
      .bind(slot, mark.mint, mark.sampled, mark.usd)
      .run()
  }
  if (incomplete) throw Error('Incomplete tracker run')
}

export default {
  async scheduled(controller: ScheduledController, env: Env) {
    // A delayed retry must never write today's prices into an earlier window.
    controller.noRetry()
    if (controller.cron === '17 * * * *') {
      const outcomes = await recover(env.DB, Date.now(), (path) =>
        coinGecko(path, env.COINGECKO_API_KEY),
      )
      console.log('Chart recovery', {
        checked: outcomes.length,
        added: outcomes.reduce((n, r) => n + r.added, 0),
        unavailable: outcomes.filter((r) => r.unavailable).length,
      })
      return
    }
    if (Date.now() - controller.scheduledTime < interval)
      await collect(env, controller.scheduledTime)
  },

  async fetch(req: Request, env: Env) {
    if (!env.TRACKER_SECRET || req.headers.get('authorization') !== 'Bearer ' + env.TRACKER_SECRET)
      return new Response(null, { status: 401 })
    const path = new URL(req.url).pathname
    if (req.method !== 'POST') return new Response(null, { status: 404 })
    // Operator-only routes. No public Next.js route forwards these paths.
    if (path === '/probe') {
      const { tokens } = await coverage(env.DB, Date.now())
      const missing = tokens.filter((t) => !known[t.mint] && t.missing).map((t) => t.mint)
      const statuses: Record<string, string> = {}
      await alternateMarks(
        missing,
        Date.now(),
        (mint, status) => {
          statuses[mint] = status
        },
        env.SOLANA_RPC_URL,
      ).catch(() => {
        for (const mint of missing.slice(0, 5)) statuses[mint] = 'Jupiter request failed'
      })
      return Response.json(statuses, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (path === '/coverage' || path === '/recover') {
      const result =
        path === '/coverage'
          ? await coverage(env.DB, Date.now())
          : await recover(env.DB, Date.now(), (path) => coinGecko(path, env.COINGECKO_API_KEY))
      return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
    }
    if (!['/register', '/history'].includes(path)) return new Response(null, { status: 404 })
    const data = await req.json().catch(() => null)
    if (!validList(data?.mints, (mint) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)))
      return new Response(null, { status: 400 })
    if (path === '/register') {
      await register(env.DB, data.mints, Date.now())
      return new Response(null, { status: 204 })
    }
    if (!validRange(data.from, data.before)) return new Response(null, { status: 400 })
    return Response.json(
      await history(env.DB, data.mints, data.from, data.before, data.chart === true),
      {
        headers: { 'Cache-Control': 'no-store' },
      },
    )
  },
}
