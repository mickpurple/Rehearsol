import assert from 'node:assert/strict'
import test from 'node:test'
import { analyze } from '../lib/analysis.ts'
import { marketMints, observe } from '../lib/dashboard.ts'
import { currentPrices, PRICE_MAX_AGE, sample } from '../lib/portfolio.ts'
import { fresh, mirrorWallet, settle, watchWallet } from '../lib/session.ts'
import { known, SOL, USD } from '../lib/tokens.ts'
import { compareTrade, tradeMint, tradeWindow } from '../lib/trades.ts'

const now = 1_000_000
const marks = (sol, usdc = 1) => ({
  [SOL]: { usd: sol, time: now - 5 },
  [USD]: { usd: usdc, time: now },
})
const buy = { input: USD, output: SOL, amount: 200, received: 2, time: now }
const sale = { input: SOL, output: USD, amount: 1, received: 120, time: now }
const fill = (s, q) => settle(s, known[SOL], q, marks(100), now + 1)

test('buy and sale reprice both sides including USDC and use the older price time', () => {
  assert.equal(tradeMint(buy), SOL)
  assert.equal(tradeMint(sale), SOL)
  const prices = marks(110, 0.95)
  assert.deepEqual(compareTrade(buy, prices), {
    kept: 190,
    received: 220,
    difference: 30,
    time: now - 5,
  })
  assert.deepEqual(compareTrade(sale, prices), {
    kept: 110,
    received: 114,
    difference: 4,
    time: now - 5,
  })
  assert.equal(compareTrade(sale, marks(150)).difference, -30)
  assert.equal(compareTrade(buy, marks(100)).difference, 0)
})

test('later sales leave individual comparisons intact while portfolio uses actual quantities', () => {
  const start = observe(fresh(), marks(100), now)
  const partial = fill(fill(start, buy), sale)
  const closed = fill(partial, { ...sale, received: 100 })
  const current = marks(130)
  assert.equal(analyze(partial, current).impact, 50)
  assert.equal(analyze(closed, current).impact, 20)
  assert.deepEqual(
    closed.trades.map((t) => compareTrade(t, current).difference),
    [-30, -10, 60],
  )
  assert.equal(analyze(closed, current).realized, 20)
})

test('no comparison when a price is missing, invalid or stale', () => {
  for (const usd of [undefined, NaN, Infinity, -1, 0]) {
    assert.equal(compareTrade(buy, marks(usd)), undefined)
    assert.equal(compareTrade(sale, { ...marks(100), [USD]: { usd, time: now } }), undefined)
  }
  const prices = currentPrices(marks(100), now + PRICE_MAX_AGE - 5)
  assert.ok(prices[USD])
  assert.equal(prices[SOL], undefined)
  assert.equal(compareTrade(sale, prices), undefined)
  assert.equal(compareTrade(buy, {}), undefined)
})

test('trade pages request prices for closed long-tail positions only when visible', () => {
  const trades = Array.from({ length: 12 }, (_, i) => ({ ...sale, input: 'closed' + i }))
  const first = tradeWindow(trades, 0)
  const last = tradeWindow(trades, 1)
  assert.equal(first.trades.length, 10)
  assert.equal(last.pages, 2)
  assert.equal(marketMints(fresh(), undefined, [], last.trades), 'closed10,closed11')
  assert.deepEqual(tradeWindow([], 1), { page: 0, pages: 0, trades: [] })
  assert.deepEqual(tradeWindow(trades, 5), last)
})

test('a deposit changes the wallet comparison alone and no old benchmark is invented', () => {
  const wallet = { holdings: { [SOL]: 2 }, address: 'example', tokens: [], omitted: 0 }
  const copy = mirrorWallet(watchWallet(fresh(), wallet), wallet, 200, marks(100))
  const start = { ...copy, ticks: [{ time: now, practice: 200, wallet: 200 }] }
  const marked = observe(start, marks(100), now + 1)
  assert.equal(marked.ticks[0].held, undefined)
  assert.equal(marked.ticks[1].held, 200)
  const changed = watchWallet(fill(marked, sale), { ...wallet, holdings: { [SOL]: 5 } })
  const next = observe(changed, marks(150), now + 2)
  assert.deepEqual(next.ticks.at(-1), { time: now + 2, practice: 270, held: 300, wallet: 750 })
  assert.equal(analyze(next, marks(150)).impact, -30)
  const last = next.ticks.at(-1)
  assert.equal(sample(next.ticks, { ...last, held: 310 }).length, next.ticks.length + 1)
})
