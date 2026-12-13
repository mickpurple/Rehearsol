import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyQuote,
  valueOf,
  sample,
  nextDue,
  startingUnits,
  chartSamples,
} from '../lib/portfolio.ts'
const q = { time: 100, input: 'USD', output: 'SOL', amount: 10, received: 0.12 }
test('fills keep the original wallet untouched and support round trips', () => {
  const start = { USD: 12 }
  const bought = applyQuote(start, q, 101)
  assert.deepEqual(bought, { USD: 2, SOL: 0.12 })
  assert.deepEqual(
    applyQuote(bought, { ...q, input: 'SOL', output: 'USD', received: 9, amount: 0.12 }, 110),
    { USD: 11 },
  )
  assert.deepEqual(start, { USD: 12 })
})
test('expired, oversize and empty fills do not settle', () => {
  assert.throws(() => applyQuote({ USD: 10 }, q, 21000))
  assert.throws(() => applyQuote({ USD: 9 }, q, 100))
  assert.throws(() => applyQuote({ USD: 20 }, { ...q, received: 0 }, 100))
})
test('unknown positions are flagged', () =>
  assert.deepEqual(valueOf({ SOL: 1.5, B: 1 }, { SOL: { usd: 2 } }), { total: 3, missing: 1 }))
test('retain first observation, skip duplicate', () => {
  const tick = { time: 0, practice: 4 }
  assert.equal(sample([tick], tick).length, 1)
  assert.equal(sample(Array(720).fill(tick), { time: 1, practice: 5 })[0], tick)
})
test('advance past missed periods without buying repeatedly', () =>
  assert.equal(nextDue(0, 7, 16 * 86400000), 21 * 86400000))

test('practice budget uses live USDC price at entry', () => {
  const amount = startingUnits(1000, 0.99985)
  assert.equal((amount * 0.99985).toFixed(2), '1000.00')
  assert.throws(() => startingUnits(1000, 0))
})
test('sparse data interpolates without adding peaks', () => {
  assert.deepEqual(chartSamples([0, 10, 4], 5), [0, 5, 10, 7, 4])
  assert.deepEqual(chartSamples([1], 10), [1])
})
