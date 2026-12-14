import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { activeMints, compact, history, register } from '../tracker/storage.ts'
import worker from '../tracker/worker.ts'
import { day, hour, interval, pageSize } from '../lib/history-api.ts'
import { USD, SOL, core } from '../lib/tokens.ts'

// Exercise the migration and the actual SQL with a small D1 binding adapter.
function database(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync(new URL('../tracker/migrations/0001_prices.sql', import.meta.url), 'utf8'))
  return {
    prepare(query) {
      const stmt = sql.prepare(query)
      return {
        bind(...args) {
          return {
            run: () => stmt.run(...args),
            all: () => ({ results: stmt.all(...args) }),
            first: () => stmt.get(...args),
          }
        },
      }
    },
    batch: (statements) => statements.map((s) => s.run()),
  }
}

const envFor = (t) => ({
  DB: database(t),
  TRACKER_SECRET: crypto.randomUUID(),
  COINGECKO_API_KEY: 'test',
})
const slot = 20000 * day
const tick = (time) => ({ scheduledTime: time, noRetry() {} })
const seed = (db, time, prices) =>
  db
    .prepare('INSERT INTO snapshots VALUES (?,?,?)')
    .bind(time, time + 1000, JSON.stringify(prices))
    .run()

test('the Worker requires authentication and rejects malformed mints and ranges', async (t) => {
  const env = envFor(t)
  const post = (path, data, secret = env.TRACKER_SECRET) =>
    worker.fetch(
      new Request('https://tracker.invalid/' + path, {
        method: 'POST',
        headers: { authorization: 'Bearer ' + secret },
        body: JSON.stringify(data),
      }),
      env,
    )
  assert.equal((await post('register', { mints: [SOL] }, 'invalid')).status, 401)
  for (const mints of [[], [SOL, SOL], ['not-a-mint'], [{}]]) {
    assert.equal((await post('register', { mints })).status, 400)
  }
  assert.equal((await post('history', { mints: [SOL], from: 2, before: 1 })).status, 400)
  assert.equal((await post('register', { mints: [SOL, USD] })).status, 204)
  seed(env.DB, slot, { [SOL]: 110, [USD]: 1 })
  const response = await post('history', { mints: [SOL], from: slot, before: slot + interval })
  assert.deepEqual(await response.json(), { rows: [[slot + 1000, [110]]] })
})

test('registration is shared, capped, renewable at capacity, and expires unused mints', async (t) => {
  const db = database(t)
  await register(db, [SOL, USD], slot)
  await register(db, [SOL, USD], slot)
  assert.equal((await activeMints(db, slot)).length, 2)
  await register(
    db,
    Array.from({ length: 1100 }, (_, i) => 'test' + i),
    slot,
  )
  assert.equal((await activeMints(db, slot)).length, 1000)
  await register(db, [SOL], slot + day)
  await compact(db, slot + 91 * day)
  assert.deepEqual(await activeMints(db, slot + 91 * day), [SOL])
})

test('rollups preserve actual samples and a missing opening slot never wipes the whole hour', async (t) => {
  const db = database(t)
  const old = slot - 100 * day,
    middle = slot - 9 * day,
    recent = slot - day
  for (const start of [old, middle, recent]) {
    for (const offset of [interval, interval * 2, hour]) seed(db, start + offset, { [SOL]: offset })
  }
  await compact(db, slot)
  await compact(db, slot)
  const page = await history(db, [USD, SOL], 0, slot)
  assert.deepEqual(
    page.rows.map(([time]) => time - 1000),
    [
      recent + hour,
      recent + 2 * interval,
      recent + interval,
      middle + hour,
      middle + interval,
      old + interval,
    ],
  )
  assert.deepEqual(page.rows.at(-1)[1], [null, interval])
})

test('paging uses the scheduled slot and returns requested columns in order without repeats', async (t) => {
  const db = database(t)
  for (let i = 0; i <= pageSize; i++) seed(db, slot + i * interval, { [SOL]: i, [USD]: 1 })
  const mints = [USD, SOL, ...Array.from({ length: 94 }, (_, i) => 'extra' + i)]
  const a = await history(db, mints, slot, slot + (pageSize + 1) * interval)
  const b = await history(db, mints, slot, a.before)
  assert.equal(a.rows.length, pageSize)
  assert.equal(b.rows.length, 1)
  assert.equal(b.before, undefined)
  assert.deepEqual(b.rows[0][1].slice(0, 3), [1, 0, null])
})

test('cron batches once per 100 mints, skips stale and invalid prices, and deduplicates slots', async (t) => {
  const env = envFor(t)
  const now = Date.now()
  const stale = core[1].mint
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls++
    const parsed = new URL(url)
    assert.equal(parsed.origin, 'https://pro-api.coingecko.com')
    const mints = parsed.pathname.split('/').at(-1).split(',')
    assert.ok(mints.length <= 100)
    const token_prices = {},
      last_trade_timestamp = {}
    for (const mint of mints) {
      token_prices[mint] = mint === SOL ? '120' : mint === USD ? '0' : '1'
      if (mint !== SOL)
        last_trade_timestamp[mint] = Math.floor(now / 1000) - (mint === stale ? 500 : 1)
    }
    return Response.json({ data: { attributes: { token_prices, last_trade_timestamp } } })
  })
  await worker.scheduled(tick(now), env)
  assert.equal(calls, 0)
  await register(
    env.DB,
    [SOL, USD, stale, ...Array.from({ length: 98 }, (_, i) => 'extra' + i)],
    now,
  )
  await worker.scheduled(tick(now - interval * 2), env)
  assert.equal(calls, 0)
  await worker.scheduled(tick(now), env)
  await worker.scheduled(tick(now), env)
  assert.equal(calls, 2)
  const result = await history(env.DB, [SOL, USD, stale], 0, now + 1)
  assert.equal(result.rows.length, 1)
  assert.deepEqual(result.rows[0][1], [120, null, null])
})

test('a failed provider batch leaves the successful batch available and reports the failure', async (t) => {
  const env = envFor(t)
  const now = Date.now()
  const mints = Array.from({ length: 101 }, (_, i) => String(100 + i))
  await register(env.DB, mints, now)
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('100,')
      ? new Response(null, { status: 429 })
      : Response.json({
          data: {
            attributes: {
              token_prices: { 200: 1 },
              last_trade_timestamp: { 200: Math.floor(now / 1000) },
            },
          },
        }),
  )
  await assert.rejects(worker.scheduled(tick(now), env), /Incomplete/)
  const result = await history(env.DB, ['100', '200'], 0, now + 1)
  assert.deepEqual(result.rows[0][1], [null, 1])
})

test('the app does not contact a tracker without both settings or over insecure remote HTTP', async (t) => {
  const { tracker } = await import('../lib/tracker.ts')
  const config = { TRACKER_SECRET: '', TRACKER_URL: 'https://tracker.invalid' }
  const send = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('Unexpected request')
  })
  assert.equal(await tracker('/history', {}, config), undefined)
  config.TRACKER_SECRET = crypto.randomUUID()
  config.TRACKER_URL = 'http://tracker.invalid'
  await assert.rejects(tracker('/history', {}, config), /Invalid tracker/)
  assert.equal(send.mock.callCount(), 0)
})
