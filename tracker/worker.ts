import type { D1Database, ScheduledController } from '@cloudflare/workers-types'
import { hour, interval, validList, validRange } from '../lib/history-api.ts'
import { activeMints, compact, history, register } from './storage.ts'

type Env = { DB: D1Database; TRACKER_SECRET: string; COINGECKO_API_KEY: string }
type Attributes = {
  token_prices?: Record<string, string>
  last_trade_timestamp?: Record<string, string>
}

async function pricesFor(mints: string[], key: string) {
  const endpoint =
    'https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/'
  const res = await fetch(endpoint + mints.join(','), {
    headers: { 'x-cg-pro-api-key': key },
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw Error('Price batch failed')
  const json = (await res.json()) as { data?: { attributes?: Attributes } }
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
  if (Object.keys(prices).length)
    await db
      .prepare('INSERT OR IGNORE INTO snapshots(slot, observed, prices) VALUES (?, ?, ?)')
      .bind(slot, Date.now(), JSON.stringify(prices))
      .run()
  if (results.some((result) => result.status === 'rejected')) throw Error('Incomplete tracker run')
}

export default {
  async scheduled(controller: ScheduledController, env: Env) {
    // A delayed retry must never write today's prices into an earlier window.
    controller.noRetry()
    if (Date.now() - controller.scheduledTime < interval)
      await collect(env, controller.scheduledTime)
  },

  async fetch(req: Request, env: Env) {
    if (!env.TRACKER_SECRET || req.headers.get('authorization') !== 'Bearer ' + env.TRACKER_SECRET)
      return new Response(null, { status: 401 })
    const path = new URL(req.url).pathname
    if (req.method !== 'POST' || !['/register', '/history'].includes(path))
      return new Response(null, { status: 404 })
    const data = await req.json().catch(() => null)
    if (!validList(data?.mints, (mint) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)))
      return new Response(null, { status: 400 })
    if (path === '/register') {
      await register(env.DB, data.mints, Date.now())
      return new Response(null, { status: 204 })
    }
    if (!validRange(data.from, data.before)) return new Response(null, { status: 400 })
    return Response.json(await history(env.DB, data.mints, data.from, data.before), {
      headers: { 'Cache-Control': 'no-store' },
    })
  },
}
