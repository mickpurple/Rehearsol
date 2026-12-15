import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { activeMints, compact, history, register } from '../tracker/storage.ts'
import worker from '../tracker/worker.ts'
import { recoverySQL, coverage, recover } from '../tracker/recovery.ts'
import { day, hour, interval, pageSize } from '../lib/history-api.ts'
import { USD, SOL, core } from '../lib/tokens.ts'

// Exercise the migration and the actual SQL with a small D1 binding adapter.
function database(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  sql.exec(readFileSync(new URL('../tracker/migrations/0001_prices.sql', import.meta.url), 'utf8'))
  sql.exec(
    readFileSync(new URL('../tracker/migrations/0002_chart_prices.sql', import.meta.url), 'utf8'),
  )
  sql.exec(
    readFileSync(new URL('../tracker/migrations/0003_coverage.sql', import.meta.url), 'utf8'),
  )
  return {
    exec: (query) => sql.exec(query),
    prepare(query) {
      const stmt = sql.prepare(query)
      return {
        run: () => ({ meta: stmt.run() }),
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
  assert.equal((await post('coverage', {}, 'invalid')).status, 401)
  assert.equal((await post('recover', {}, 'invalid')).status, 401)
  for (const mints of [[], [SOL, SOL], ['not-a-mint'], [{}]]) {
    assert.equal((await post('register', { mints })).status, 400)
  }
  assert.equal((await post('history', { mints: [SOL], from: 2, before: 1 })).status, 400)
  assert.equal((await post('register', { mints: [SOL, USD] })).status, 204)
  seed(env.DB, slot, { [SOL]: 110, [USD]: 1 })
  const response = await post('history', { mints: [SOL], from: slot, before: slot + interval })
  assert.deepEqual(await response.json(), { rows: [[slot + 1000, [110]]] })
})

const longTail = 'xoUSDq85Rjsb6SbUwJyreFgeWQvxdkT7R3c3g7s6p5Y'
test('audit includes never-priced tokens, skips pre-registration times and separates missed runs', async (t) => {
  const db = database(t)
  await register(db, [SOL, USD], slot)
  seed(db, slot, { [SOL]: 1 })
  await register(db, [longTail], slot + interval)
  seed(db, slot + 2 * interval, { [SOL]: 2, [USD]: 1 })
  const now = slot + 3 * interval
  const report = await coverage(db, now)
  assert.equal(report.skipped, 1)
  assert.equal(report.tokens.length, 3)
  assert.equal(report.tokens.find((t) => t.mint === SOL).missing, 0)
  assert.equal(report.tokens.find((t) => t.mint === longTail).missing, 1)
  const calls = []
  const result = await recover(db, now, async (path) => {
    calls.push(path)
    if (path.includes('usd-coin'))
      return {
        prices: [
          [slot, 0.99],
          [slot + 5000, 0.5],
        ],
      }
    if (path.includes('/ohlcv/'))
      return {
        data: {
          attributes: {
            ohlcv_list: [
              [(slot + 2 * interval) / 1000, 1, 1, 1, 3, 42],
              [(slot + 2 * interval - 300000) / 1000, 1, 1, 1, 2, 42],
            ],
          },
        },
      }
    return { prices: [] }
  })
  assert.equal(calls.length, 3)
  assert.equal(
    result.reduce((n, r) => n + r.added, 0),
    2,
  )
  const chart = await history(db, [USD, longTail], slot, now, true)
  assert.deepEqual(
    chart.rows.map((r) => r[1]),
    [
      [1, 2],
      [0.99, null],
    ],
  )
  assert.deepEqual(
    (await history(db, [USD, longTail], slot, now)).rows.map((r) => r[1]),
    [
      [1, null],
      [null, null],
    ],
  )
  assert.ok((await coverage(db, now)).tokens.every((t) => !t.missing))
})

test('recovery limits attempts, rotates unavailable coins and refuses empty or unfinished candles', async (t) => {
  const db = database(t)
  await register(
    db,
    core.map((t) => t.mint),
    slot,
  )
  seed(db, slot, {})
  let reads = 0
  const read = async () => {
    reads++
    return {
      data: {
        attributes: {
          ohlcv_list: [
            [slot / 1000, 1, 1, 1, 9, 1],
            [(slot - 300000) / 1000, 1, 1, 1, 2, 0],
          ],
        },
      },
    }
  }
  const first = await recover(db, slot + interval, read)
  assert.equal(first.length, 4)
  assert.equal(reads, 8)
  assert.equal((await recover(db, slot + hour, read)).length, 2)
  assert.equal((await recover(db, slot + 2 * hour, read)).length, 0)
  assert.ok((await coverage(db, slot + 2 * hour)).tokens.every((t) => t.missing === 1))
})

test('the hourly trigger repairs charts without creating observations', async (t) => {
  const env = envFor(t)
  const start = Math.floor(Date.now() / interval) * interval - interval
  await register(env.DB, [USD], start)
  seed(env.DB, start, {})
  t.mock.method(globalThis, 'fetch', async () => Response.json({ prices: [[start, 0.991]] }))
  await worker.scheduled({ ...tick(Date.now()), cron: '17 * * * *' }, env)
  const result = await history(env.DB, [USD], start, Date.now(), true)
  assert.deepEqual(result.rows, [[start + 1000, [0.991]]])
})

test('Jupiter fallback checks actual block time and keeps quotes out of checkpoints', async (t) => {
  const env = envFor(t)
  env.SOLANA_RPC_URL = 'https://rpc.invalid/'
  const now = Date.now()
  const other = '1'.repeat(32)
  await register(env.DB, [longTail, other, SOL], now)
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.includes('coingecko.com'))
      return Response.json({ data: { attributes: { token_prices: { [SOL]: 133 } } } })
    if (url.includes('api.jup.ag'))
      return Response.json({
        [longTail]: { blockId: 42, usdPrice: 0.997 },
        [other]: { blockId: 43, usdPrice: 2 },
      })
    assert.equal(url, env.SOLANA_RPC_URL)
    assert.equal(init.redirect, 'manual')
    const body = JSON.parse(init.body)
    return Response.json({ result: Math.floor(now / 1000) - (body.params[0] === 42 ? 45 : 500) })
  })
  await worker.scheduled(tick(now), env)
  const prices = async (chart) =>
    (await history(env.DB, [SOL, longTail, other], 0, now + 1, chart)).rows[0][1]
  assert.deepEqual(await prices(true), [133, 0.997, null])
  assert.deepEqual(await prices(false), [133, null, null])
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

test('chart recovery uses only preceding samples, never overwrites or enters journal reads', async (t) => {
  const db = database(t)
  seed(db, slot, { [SOL]: 100 })
  seed(db, slot + interval, { [SOL]: 101, [USD]: 0.98 })
  seed(db, slot + 2 * interval, { [SOL]: 102 })
  const sql = recoverySQL('USDC', [
    [slot - 9000, 0.99],
    [slot, 0.997],
    [slot + 2000, 1.01],
    [slot + 2 * interval + 1000 - 300000, 1.02],
    [slot + 2 * interval + 1001, 1.03],
    [slot + 2 * interval, 0],
  ])
  db.exec(sql)
  db.exec(sql)
  const get = async (chart) =>
    (await history(db, [SOL, USD], slot, slot + 3 * interval, chart)).rows.map((r) => r[1])
  assert.deepEqual(await get(true), [
    [102, null],
    [101, 0.98],
    [100, 0.997],
  ])
  assert.deepEqual(await get(false), [
    [102, null],
    [101, 0.98],
    [100, null],
  ])
  assert.throws(() => recoverySQL('USDC', [[slot, Infinity]]))
  assert.throws(() => recoverySQL('unknown', [[slot, 1]]))
})

test('null USDC triggers one batched fallback, preserving real quotes and rejecting old ones', async (t) => {
  const env = envFor(t)
  const now = Date.now()
  await register(env.DB, [USD, SOL, core[1].mint], now)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url)
    if (url.includes('/onchain/'))
      return Response.json({
        data: { attributes: { token_prices: { [SOL]: '120', [USD]: null } } },
      })
    return Response.json({
      'usd-coin': { usd: 0.994, last_updated_at: Math.floor(now / 1000) - 10 },
      'jupiter-exchange-solana': { usd: 3, last_updated_at: Math.floor(now / 1000) - 300 },
      solana: { usd: 999, last_updated_at: Math.floor(now / 1000) - 10 },
    })
  })
  await worker.scheduled(tick(now), env)
  assert.equal(calls.length, 2)
  assert.equal(new URL(calls[1]).searchParams.get('ids'), 'jupiter-exchange-solana,usd-coin')
  const result = await history(env.DB, [SOL, USD, core[1].mint], 0, now + 1)
  assert.deepEqual(result.rows[0][1], [120, 0.994, null])
})

test('fallback outage retains the other live prices', async (t) => {
  const env = envFor(t)
  const now = Date.now()
  await register(env.DB, [SOL, USD], now)
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.includes('/onchain/')
      ? Response.json({ data: { attributes: { token_prices: { [SOL]: '100' } } } })
      : new Response(null, { status: 503 }),
  )
  await assert.rejects(worker.scheduled(tick(now), env), /Incomplete/)
  const result = await history(env.DB, [SOL, USD], 0, now + 1)
  assert.deepEqual(result.rows[0][1], [100, null])
})

test('cron batches once per 100 mints, retries missing core prices once, and deduplicates slots', async (t) => {
  const env = envFor(t)
  const now = Date.now()
  const stale = core[1].mint
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls++
    const parsed = new URL(url)
    assert.equal(parsed.origin, 'https://pro-api.coingecko.com')
    if (parsed.pathname.endsWith('/simple/price')) return Response.json({})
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
  assert.equal(calls, 3)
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
