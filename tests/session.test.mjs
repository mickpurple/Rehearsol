import test from 'node:test'
import assert from 'node:assert/strict'
import { hasActivity, marketMints, observe, portfolioValues } from '../lib/dashboard.ts'
import { fresh, mirrorWallet, restoreSession, settle, watchWallet } from '../lib/session.ts'
import { known, SOL, USD } from '../lib/tokens.ts'

const now = 100_000
const sol = known[SOL]
const prices = { [USD]: { usd: 1, time: now }, [SOL]: { usd: 100, time: now } }
const quote = { input: USD, output: SOL, amount: 10, received: 0.1, time: now }
const funded = () => observe(fresh(100), prices, now)
const wallet = {
  address: 'example',
  holdings: { [SOL]: 2, custom: 1 },
  tokens: [{ mint: 'custom', name: 'Custom', symbol: 'C', decimals: 6 }],
  omitted: 2,
  time: now,
}

test('the first USDC rate fixes the quantity even if the price changes later', () => {
  const start = observe(fresh(100), { [USD]: { usd: 0.8 } }, now)
  assert.equal(start.pendingUSD, undefined)
  assert.equal(start.holdings[USD], 125)
  const next = observe(start, prices, now)
  assert.equal(next.holdings[USD], 125)
  assert.deepEqual(next.ticks, [{ time: now, practice: 125, held: 125, wallet: undefined }])
})

test('market requests prioritize holdings and deduplicate non-core mints', () => {
  const session = {
    ...funded(),
    wallet,
    holdings: { [USD]: 100, held: 1 },
  }
  const matches = [sol, { mint: 'custom' }, { mint: 'match' }]
  assert.equal(marketMints(session, { mint: 'selected' }, matches), 'custom,held,match,selected')
  const many = Array.from({ length: 100 }, (_, i) => ({ mint: 'match' + i }))
  const limited = marketMints(session, undefined, many).split(',')
  assert.equal(limited.length, 96)
  assert.ok(limited.includes('held') && limited.includes('custom'))
})

test('a mirror starts fresh and only copies priced positions, keeping the full wallet snapshot', () => {
  const previous = watchWallet(settle(funded(), sol, quote, prices, now), wallet)
  const view = portfolioValues(previous, prices)
  assert.equal(view.wallet.omitted, 3)
  const copy = mirrorWallet(previous, view.wallet, view.actual.total, prices)
  assert.deepEqual(copy.holdings, { [SOL]: 2 })
  assert.deepEqual(copy.copied, [SOL])
  assert.notEqual(copy.holdings, view.wallet.holdings)
  assert.equal(copy.wallet, wallet)
  assert.equal(copy.start, 200)
  assert.equal(copy.pendingUSD, undefined)
  assert.deepEqual([copy.trades, copy.ticks], [[], []])
})

test('losing the price of a copied asset pauses comparison even after a practice sale', () => {
  const all = { ...prices, custom: { usd: 5, time: now } }
  const session = mirrorWallet(watchWallet(funded(), wallet), wallet, 205, all)
  const first = observe(session, all, now)
  assert.deepEqual(first.ticks, [{ time: now, practice: 205, held: 205, wallet: 205 }])
  const sale = { input: 'custom', output: USD, amount: 1, received: 5, time: now }
  const sold = settle(first, wallet.tokens[0], sale, all, now)
  const view = portfolioValues(sold, prices)
  assert.equal(view.practice.missing, 0)
  assert.equal(view.actual.missing, 1)
  const tick = observe(sold, prices, now + 86_400_000).ticks.at(-1)
  assert.equal(tick.practice, 205)
  assert.equal(tick.held, undefined)
  assert.equal(tick.wallet, undefined)
})

test('changing or removing the watch address leaves practice holdings independent', () => {
  const session = mirrorWallet(watchWallet(funded(), wallet), wallet, 205, {
    ...prices,
    custom: { usd: 5, time: now },
  })
  assert.equal(watchWallet(session, { ...wallet, time: now + 1 }).mirror, wallet.address)
  for (const replacement of [undefined, { ...wallet, address: 'different' }]) {
    const next = watchWallet(session, replacement)
    assert.equal(next.mirror, undefined)
    assert.equal(next.copied, undefined)
    assert.equal(next.holdings, session.holdings)
    assert.equal(hasActivity(next), true)
  }
})

test('restoring old schedules preserves completed trades, wallet and ledger only', () => {
  const existing = watchWallet(settle(funded(), sol, quote, prices, now), wallet)
  const previous = {
    ...existing,
    trades: [quote],
    watchlist: [sol],
    ticks: [{ time: now, practice: 100 }],
  }
  const old = JSON.stringify({
    ...previous,
    plans: [{ mint: SOL, amount: 20, days: 7, due: 1, paused: false }],
  })
  const next = restoreSession(old)
  assert.deepEqual(next, JSON.parse(JSON.stringify(previous)))
  assert.deepEqual(restoreSession(JSON.stringify(next)), next)
})

test('settlement uses the latest practice balance and records the confirmation time', () => {
  const first = settle(funded(), sol, { ...quote, amount: 95, received: 0.95 }, prices, now + 50)
  assert.throws(() => settle(first, sol, quote, prices, now + 100), /Insufficient/)
  assert.equal(first.holdings[USD], 5)
  assert.equal(first.trades.length, 1)
  assert.equal(first.trades[0].filledAt, now + 50)
  assert.equal(first.trades[0].time, now)
})
