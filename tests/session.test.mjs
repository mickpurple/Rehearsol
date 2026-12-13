import test from 'node:test'
import assert from 'node:assert/strict'
import { hasActivity, marketMints, observe, portfolioValues } from '../lib/dashboard.ts'
import { DAY } from '../lib/portfolio.ts'
import { addPlan, fresh, mirrorWallet, settle, togglePlan, watchWallet } from '../lib/session.ts'
import { known, SOL, USD } from '../lib/tokens.ts'

const now = DAY * 10
const sol = known[SOL]
const prices = { [USD]: { usd: 1 }, [SOL]: { usd: 100 } }
const plan = { mint: SOL, amount: 10, days: 7, due: DAY, paused: false }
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
  assert.deepEqual(next.ticks, [{ time: now, practice: 125, wallet: undefined }])
})

test('market requests prioritize holdings and deduplicate non-core mints', () => {
  const session = {
    ...funded(),
    wallet,
    holdings: { [USD]: 100, held: 1 },
    plans: [{ ...plan, mint: 'planned' }],
  }
  const matches = [sol, { mint: 'custom' }, { mint: 'match' }]
  assert.equal(
    marketMints(session, { mint: 'selected' }, matches),
    'custom,held,match,planned,selected',
  )
  const many = Array.from({ length: 100 }, (_, i) => ({ mint: 'match' + i }))
  const limited = marketMints(session, undefined, many).split(',')
  assert.equal(limited.length, 96)
  assert.ok(limited.includes('held') && limited.includes('planned') && limited.includes('custom'))
})

test('a mirror starts fresh and only copies priced positions, keeping the full wallet snapshot', () => {
  const previous = watchWallet(
    addPlan(settle(funded(), sol, quote, 1, undefined, now), sol, plan),
    wallet,
  )
  const view = portfolioValues(previous, prices)
  assert.equal(view.wallet.omitted, 3)
  const copy = mirrorWallet(previous, view.wallet, view.actual.total, prices)
  assert.deepEqual(copy.holdings, { [SOL]: 2 })
  assert.deepEqual(copy.copied, [SOL])
  assert.notEqual(copy.holdings, view.wallet.holdings)
  assert.equal(copy.wallet, wallet)
  assert.equal(copy.start, 200)
  assert.equal(copy.pendingUSD, undefined)
  assert.deepEqual([copy.plans, copy.trades, copy.ticks], [[], [], []])
})

test('losing the price of a copied asset pauses comparison even after a practice sale', () => {
  const all = { ...prices, custom: { usd: 5 } }
  const session = mirrorWallet(watchWallet(funded(), wallet), wallet, 205, all)
  const first = observe(session, all, now)
  assert.deepEqual(first.ticks, [{ time: now, practice: 205, wallet: 205 }])
  const sale = { input: 'custom', output: USD, amount: 1, received: 5, time: now }
  const sold = settle(first, wallet.tokens[0], sale, 1, undefined, now)
  const view = portfolioValues(sold, prices)
  assert.equal(view.practice.missing, 0)
  assert.equal(view.actual.missing, 1)
  assert.equal(observe(sold, prices, now + DAY), sold)
})

test('changing or removing the watch address leaves practice holdings independent', () => {
  const session = mirrorWallet(watchWallet(funded(), wallet), wallet, 205, {
    ...prices,
    custom: { usd: 5 },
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

test('duplicate plans are rejected and resuming starts a fresh interval', () => {
  const scheduled = addPlan(funded(), sol, plan)
  assert.throws(() => addPlan(scheduled, sol, { ...plan }), /already exists/)
  const paused = togglePlan(scheduled, plan, now)
  assert.equal(paused.plans[0].paused, true)
  const resumed = togglePlan(paused, paused.plans[0], now)
  assert.equal(resumed.plans[0].due, now + 7 * DAY)
  assert.equal(resumed.plans[0].paused, false)
})

test('a delayed plan quote cannot fill after pausing, removal or another fill', () => {
  const scheduled = addPlan(funded(), sol, plan)
  const fill = (session) => settle(session, sol, quote, 1, plan, now)
  assert.throws(() => fill(togglePlan(scheduled, plan, now)), /Plan changed/)
  assert.throws(() => fill({ ...scheduled, plans: [] }), /Plan changed/)
  const filled = fill(scheduled)
  assert.equal(filled.plans[0].due, 15 * DAY)
  assert.throws(() => fill(filled), /Plan changed/)
})

test('a manual trade while a plan quote is pending cannot overspend USDC', () => {
  const scheduled = addPlan(funded(), sol, plan)
  const manual = settle(scheduled, sol, { ...quote, amount: 95, received: 0.95 }, 1, undefined, now)
  assert.throws(() => settle(manual, sol, quote, 1, plan, now), /Insufficient/)
  assert.equal(manual.holdings[USD], 5)
  assert.equal(manual.plans[0].due, plan.due)
  assert.equal(manual.trades.length, 1)
})
