import test from 'node:test'
import assert from 'node:assert/strict'
import { checkpointWindow, recoverCheckpoints, historyWindow } from '../lib/history.ts'
import { grace } from '../lib/journal.ts'
import { day, hour } from '../lib/history-api.ts'
import { SOL, USD } from '../lib/tokens.ts'
import { newBook, resetPractice } from '../lib/portfolios.ts'

const filledAt = 20_000 * day + 1212
const trade = {
  filledAt,
  input: USD,
  output: SOL,
  amount: 100,
  received: 1,
  intent: { note: 'private' },
}
const sale = { ...trade, input: SOL, output: USD, amount: 1, received: 105 }
const practice = {
  ...newBook().portfolios[0],
  pendingUSD: undefined,
  holdings: { [USD]: 1005 },
  trades: [sale, trade],
}
const book = { ...newBook(), portfolios: [practice, { ...practice, id: 'other' }] }
const now = filledAt + 8 * day
const snapshot = (delay, prices = { [SOL]: 120, [USD]: 1.01 }) => ({
  time: filledAt + delay,
  prices,
})

test('closed legs need no chart gap, query only rounded times and mints, marks survive cross-tab changes', () => {
  assert.equal(historyWindow(book), undefined)
  assert.equal(checkpointWindow(book, filledAt), undefined)
  const query = checkpointWindow(book, now)
  assert.deepEqual(Object.keys(query).sort(), ['before', 'from', 'mints'])
  assert.deepEqual(query.mints, [SOL, USD].sort())
  assert.ok(query.from < filledAt + hour && query.before > filledAt + 7 * day)
  const points = [
    snapshot(hour),
    snapshot(hour + 1, { [SOL]: 200, [USD]: 1 }),
    snapshot(day + grace - 1),
    snapshot(7 * day),
  ]
  const result = recoverCheckpoints(book, points, now)
  for (const p of result.portfolios) {
    assert.equal(p.ticks, practice.ticks)
    assert.deepEqual(Object.keys(p.trades[1].checkpoints), ['1h', '24h', '7d'])
    assert.equal(p.trades[1].checkpoints['1h'].difference, 19)
    assert.equal(p.trades[0].checkpoints['1h'].received, 105 * 1.01)
  }
  assert.equal(practice.trades[1].checkpoints, undefined)
  assert.equal(checkpointWindow(result, now), undefined)
  assert.equal(recoverCheckpoints(result, points, now), result)
  const latest = resetPractice({ ...book, portfolios: [practice] }, practice.id, 100)
  assert.equal(recoverCheckpoints(latest, points, now), latest)
})

test('no cross-row pairing, boundary, future, legacy or invalid marks', () => {
  const points = [
    snapshot(hour - 1),
    snapshot(hour, { [SOL]: 120 }),
    snapshot(hour + 1, { [USD]: 1 }),
    snapshot(hour + grace),
    snapshot(day, { [SOL]: Infinity, [USD]: 1 }),
    snapshot(7 * day),
  ]
  assert.equal(recoverCheckpoints(book, points, filledAt + 2 * day), book)
  const legacy = { portfolios: [{ trades: [{ ...trade, filledAt: undefined, time: filledAt }] }] }
  assert.equal(checkpointWindow(legacy, now), undefined)
  assert.equal(recoverCheckpoints(legacy, points, now), legacy)
})

test('preserve a foreground comparison when a delayed batch covers multiple horizons', () => {
  const existing = { time: filledAt + hour + 50, kept: 100, received: 110, difference: 10 }
  const latest = { portfolios: [{ trades: [{ ...trade, checkpoints: { '1h': existing } }] }] }
  const result = recoverCheckpoints(latest, [snapshot(hour), snapshot(day)], now)
  assert.equal(result.portfolios[0].trades[0].checkpoints['1h'], existing)
  assert.equal(result.portfolios[0].trades[0].checkpoints['24h'].difference, 19)
})
