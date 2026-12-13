import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze } from '../lib/analysis.ts'
import { marketMints, observe } from '../lib/dashboard.ts'
import { fresh, settle, addPlan, mirrorWallet, watchWallet } from '../lib/session.ts'
import { SOL, USD, known } from '../lib/tokens.ts'

const now = 100_000
const marks = (sol, usdc = 1) => ({ [USD]: { usd: usdc }, [SOL]: { usd: sol } })
const funded = () => observe(fresh(1000), marks(100), now)
const buy = (session, amount, received, rate = 1, plan) =>
  settle(
    session,
    known[SOL],
    { input: USD, output: SOL, amount, received, time: now },
    rate,
    plan,
    now,
  )
const sell = (session, amount, received, rate = 1) =>
  settle(
    session,
    known[SOL],
    { input: SOL, output: USD, amount, received, time: now },
    rate,
    undefined,
    now,
  )
const position = (report) => report.rows.find((r) => r.mint === SOL)
const close = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

test('weighted cost combines scheduled and manual buys, partial sales release proportional cost', () => {
  const plan = { mint: SOL, amount: 350, days: 7, paused: false, due: 1 }
  const first = addPlan(buy(funded(), 100, 1), known[SOL], plan)
  const second = buy(first, 350, 2, 1, plan)
  const sold = sell(second, 1, 175)
  const report = analyze(sold, marks(200))
  assert.equal(position(report).average, 150)
  assert.equal(position(report).cost, 300)
  assert.equal(report.realized, 25)
  assert.equal(report.open, 100)
  assert.equal(report.profit, 125)
  assert.equal(report.impact, 125)
  assert.equal(position(analyze(first, marks(200))).cost, 100)
})

test('closing a position keeps the loss, reopening resets average entry', () => {
  const closed = sell(buy(funded(), 100, 1), 1, 80)
  const result = analyze(closed, { [USD]: { usd: 1 } })
  assert.equal(result.profit, -20)
  assert.equal(position(result).average, undefined)
  const next = analyze(buy(closed, 75, 1), marks(85))
  assert.equal(position(next).average, 75)
  assert.equal(next.profit, -10)
})

test('USDC value changes reconcile the total against the dollar budget', () => {
  const session = sell(buy(funded(), 100, 1, 0.95), 0.5, 50, 1.05)
  const report = analyze(session, marks(110, 0.98))
  close(report.profit, 950 * 0.98 + 55 - 1000)
  close(report.realized, 0)
  close(
    report.rows.reduce((sum, item) => sum + item.impact, 0),
    report.impact,
  )
  assert.throws(() => buy(session, 5, 1, 0), /USDC/)
})

test('the hold benchmark ignores wallet transfers, tracks sales, and needs the original prices', () => {
  const wallet = { address: 'test', tokens: [], holdings: { [SOL]: 2 }, omitted: 0 }
  const start = mirrorWallet(watchWallet(fresh(), wallet), wallet, 200, marks(100))
  const sold = sell(start, 2, 240)
  const changed = watchWallet(sold, { ...wallet, holdings: { [USD]: 3000 } })
  const report = analyze(changed, marks(150))
  assert.equal(report.realized, 40)
  assert.equal(report.held, 300)
  assert.equal(report.impact, -60)
  assert.equal(position(report).impact, -60)
  const noSol = analyze(changed, { [USD]: { usd: 1 } })
  assert.equal(noSol.impact, undefined)
  assert.equal(noSol.profit, 40)
  assert.equal(analyze(start, {}).profit, undefined)
})

test('legacy practice holdings start a dated breakdown once fully priced', () => {
  const legacy = { ...funded(), ledger: undefined, holdings: { other: 10 } }
  assert.equal(observe(legacy, marks(100), now).ledger, undefined)
  const loaded = observe(legacy, { ...marks(100), other: { usd: 3 } }, now)
  assert.equal(loaded.ledger.origin, 'snapshot')
  assert.equal(loaded.ledger.since, now)
  assert.equal(loaded.start, 1000)
  assert.equal(analyze(loaded, { other: { usd: 4 } }).profit, 10)
  assert.equal(marketMints({ ...loaded, holdings: {} }, undefined, []), 'other')
})

test('trimming history and restoring a session do not lose cost or realized gains', () => {
  let session = funded()
  for (let i = 0; i < 80; i++) session = sell(buy(session, 100, 1), 1, 101)
  const saved = JSON.parse(JSON.stringify(session))
  assert.equal(saved.trades.length, 150)
  close(analyze(saved, marks(100)).realized, 80)
  assert.equal(fresh(500, saved).ledger, undefined)
})
