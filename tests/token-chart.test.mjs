import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { chartQuery, tokenSeries } from '../lib/token-chart.ts'
import { SOL, USD } from '../lib/tokens.ts'
import { timeline } from '../lib/timeline.ts'

const hour = 3600000
const now = 20000 * 24 * hour

test('token chart requests stay bounded to one page for each range', () => {
  assert.deepEqual(
    ['24H', '7D', '30D', '90D'].map((range) => chartQuery(range).pool),
    ['hour?limit=24', 'hour?limit=168', 'hour?limit=720', 'day?limit=90'],
  )
  assert.equal(chartQuery('90D').coin, 'days=90&interval=daily')
})

test('1H reuses the coin feed and limits five-minute pool candles to the last hour', () => {
  assert.equal(chartQuery('1H').coin, chartQuery('24H').coin)
  assert.equal(chartQuery('1H').pool, 'minute?aggregate=5&limit=12')
  const prices = [
    [now - hour - 1000, 1],
    [now - hour, 2],
    [now, 3],
  ]
  const pool = prices.map(([time, usd]) => [time / 1000, 0, 0, 0, usd])
  const series = tokenSeries(pool, '1H', true, now)
  assert.equal(series.candle, '5min')
  assert.equal(series.step, 300000)
  assert.deepEqual(series.points, prices.slice(1))
  assert.deepEqual(tokenSeries(prices, '1H', false, now).points, prices.slice(1))
})

test('pool closes keep original bucket times and exclude inactive history outside the requested window', () => {
  const row = (age, usd) => [(now - age * hour) / 1000, 2, 3, 1, usd, 99]
  const series = tokenSeries(
    [row(0, 5), row(2, 1), row(2, 4), row(3, -1), row(4, null), row(25, 7), row(-1, 6)],
    '24H',
    true,
    now,
  )
  assert.equal(series.candle, 'hour')
  assert.deepEqual(series.points, [
    [now - 2 * hour, 4],
    [now, 5],
  ])
  assert.equal(series.step, hour)
  assert.equal(tokenSeries([row(0, 1)], '90D', true, now).step, 24 * hour)
})

test('coin samples retain tiny prices, ignore invalid rows and preserve missing intervals', () => {
  const series = tokenSeries(
    [[now, 1e-8], null, [now - 600000, 5], [now - 300000, Infinity]],
    '24H',
    false,
    now,
  )
  assert.deepEqual(series.points, [
    [now - 600000, 5],
    [now, 1e-8],
  ])
  assert.equal(
    timeline(
      series.points.map(([t]) => t),
      [series.step, series.step],
      90000,
    ).length,
    2,
  )
  assert.deepEqual(tokenSeries([], '7D', false, now).points, [])
})

test('chart route shares 24H preview cache, rejects unsupported ranges and reuses pool lookup', async (t) => {
  // Resolve the app alias for this route under the Node test runner.
  const hooks = registerHooks({
    resolve(id, context, next) {
      return next(
        id.startsWith('@/') ? new URL('../' + id.slice(2) + '.ts', import.meta.url).href : id,
        context,
      )
    },
  })
  t.after(() => hooks.deregister())
  const { GET } = await import('../app/api/chart/route.ts')
  const calls = []
  const mint = '11111111111111111111111111111111'
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(new URL(url).pathname)
    if (url.includes('market_chart')) return Response.json({ prices: [[Date.now(), 10]] })
    if (url.endsWith('/pools'))
      return Response.json({
        data: [
          {
            attributes: { address: USD },
            relationships: { base_token: { data: { id: 'solana_' + mint } } },
          },
        ],
      })
    return Response.json({
      data: { attributes: { ohlcv_list: [[Math.floor(Date.now() / 1000), 0, 0, 0, 0.00005]] } },
    })
  })
  const read = (token, range) =>
    GET(new Request('http://localhost/api/chart?mint=' + token + (range ? '&range=' + range : '')))
  assert.equal((await read(SOL, 'All')).status, 400)
  assert.equal((await read(SOL, 'constructor')).status, 400)
  assert.deepEqual(await (await read(SOL)).json(), [10])
  assert.equal((await (await read(SOL, '24H')).json()).points[0][1], 10)
  assert.equal((await (await read(SOL, '1H')).json()).points[0][1], 10)
  assert.equal(calls.length, 1)
  await Promise.all([read(SOL, '7D'), read(SOL, '7D')])
  assert.equal(calls.length, 2)
  assert.equal((await (await read(mint, '30D')).json()).candle, 'hour')
  assert.equal((await (await read(mint, '90D')).json()).candle, 'day')
  assert.equal(calls.length, 5)
})
