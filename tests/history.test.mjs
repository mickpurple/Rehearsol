import test from 'node:test'
import assert from 'node:assert/strict'
import { historyWindow, loadHistory, trackingMints, withHistory } from '../lib/history.ts'
import { interval, hour, day } from '../lib/history-api.ts'
import { timeline } from '../lib/timeline.ts'
import { newBook, resetPractice } from '../lib/portfolios.ts'
import { comparePractices } from '../lib/compare-practices.ts'
import { SOL, USD, core } from '../lib/tokens.ts'

const start = 20000 * day
const time = (i) => start + i * interval
const snapshot = (i) => ({ time: time(i), prices: { [SOL]: 120, [USD]: 1 } })
const practice = () => ({
  id: 'main',
  name: 'Private portfolio',
  since: start,
  holdings: { [USD]: 960, [SOL]: 0.5 },
  trades: [
    { filledAt: time(4), input: SOL, output: USD, amount: 0.5, received: 60 },
    {
      filledAt: time(2),
      input: USD,
      output: SOL,
      amount: 100,
      received: 1,
      intent: { note: 'private note' },
    },
  ],
  ledger: { since: start, positions: { [USD]: { openingUnits: 1000 } } },
  ticks: [
    { time: start, practice: 1000, wallet: 500 },
    { time: time(6), practice: 1020, wallet: 600 },
  ],
})

test('a buy and partial sale use their actual fill boundaries, leaving wallet points and local records intact', () => {
  const p = practice()
  const original = structuredClone(p)
  const result = withHistory(
    p,
    Array.from({ length: 7 }, (_, i) => snapshot(i)),
  )
  assert.deepEqual(
    result.ticks.map((t) => t.practice),
    [1000, 1000, 1020, 1020, 1020, 1020, 1020],
  )
  assert.equal(result.ticks[2].held, 1000)
  assert.deepEqual(
    result.ticks.filter((t) => t.wallet !== undefined),
    p.ticks,
  )
  assert.deepEqual(p, original)
  assert.equal(result.trades, p.trades)
  const different = withHistory(
    p,
    [1, 2, 3, 4, 5].map((i) => ({ time: time(i), prices: { [SOL]: 80, [USD]: 1.02 } })),
  )
  assert.deepEqual(
    different.ticks.slice(1, -1).map((t) => t.practice),
    [1020, 998, 998, 1019.2, 1019.2],
  )
})

test('never value a missing token at zero or replace dense local marks', () => {
  const p = practice()
  p.ticks.splice(1, 0, { time: time(1), practice: 999 })
  const samples = [
    { time: time(0.5), prices: { [USD]: 1 } },
    { time: time(2), prices: { [USD]: 1 } },
    snapshot(3),
  ]
  const result = withHistory(p, samples)
  assert.deepEqual(
    result.ticks.map((t) => t.time),
    [start, time(1), time(3), time(6)],
  )
  p.ledger.positions[core[1].mint] = { openingUnits: 2 }
  assert.equal(withHistory(p, samples).ticks[2].held, undefined)
})

test('truncated journals, unknown fill times, and resets prevent speculative history', () => {
  const p = practice()
  const samples = [snapshot(1), snapshot(3), snapshot(5)]
  assert.deepEqual(
    withHistory({ ...p, fillCount: 151 }, samples).ticks.map((t) => t.time),
    [start, time(3), time(5), time(6)],
  )
  const book = resetPractice({ ...newBook(), portfolios: [p] }, p.id, 200)
  assert.equal(withHistory(book.portfolios[0], samples).ticks.length, 0)
  delete p.trades[0].filledAt
  assert.equal(withHistory(p, samples), p)
})

test('tracking and gap queries omit notes, amounts, addresses, wallet-only tokens and search activity', () => {
  const p = practice()
  p.ledger.positions[core[2].mint] = { openingUnits: 2 }
  p.ledger.positions[core[4].mint] = { openingUnits: 0 }
  const book = {
    portfolios: [p],
    watchlist: [core[3]],
    wallet: { address: 'private wallet', holdings: { [core[5].mint]: 5, [core[1].mint]: 3 } },
  }
  const expected = [USD, SOL, core[2].mint].sort()
  assert.deepEqual(trackingMints(book), expected)
  assert.deepEqual(historyWindow(book), { from: start - hour, before: time(6), mints: expected })
  p.ticks.pop()
  assert.equal(historyWindow(book), undefined)
})

test('two practices share exact archived times even with unequal initial balances', () => {
  const a = practice()
  const b = {
    ...practice(),
    id: 'b',
    holdings: { [USD]: 500 },
    trades: [],
    ticks: [
      { time: start, practice: 500 },
      { time: time(6), practice: 500 },
    ],
  }
  const samples = [snapshot(1), snapshot(3), snapshot(5)]
  const report = comparePractices(
    withHistory(a, samples),
    withHistory(b, samples),
    { [USD]: { usd: 1, time: time(6) }, [SOL]: { usd: 120, time: time(6) } },
    time(6),
  )
  assert.deepEqual(
    report.points.map((t) => t.time),
    [start, time(1), time(3), time(5), time(6)],
  )
})

test('pages merge by timestamp across token chunks and retain hourly and daily resolution', async () => {
  const mints = Array.from({ length: 97 }, (_, i) => 'token' + i)
  const window = { from: start - 100 * day, before: start, mints }
  const points = await loadHistory(
    window,
    async ({ mints, before }) => {
      const values = mints.map((_, i) => (i === 2 ? null : i + 1))
      if (before === start)
        return {
          rows: [
            [start - day, values],
            [start + interval, values],
          ],
          before: start - 2 * day,
        }
      return {
        rows: [
          [start - 9 * day, values],
          [start - 92 * day, values],
        ],
      }
    },
    start,
  )
  assert.deepEqual(
    points.map((t) => t.step),
    [day, hour, undefined],
  )
  assert.equal(points[0].prices.token96, 1)
  assert.equal(points[0].prices.token2, undefined)
  assert.equal(timeline([0, hour, 3 * hour], [hour, hour, hour]).length, 2)
  assert.equal(timeline([0, day, 3 * day], [day, day, day]).length, 2)
  assert.equal(timeline([0, 2 * interval]).length, 2)
})

test('a backwards clock keeps the browser recording order without reconstructed points', () => {
  const p = practice()
  p.ticks.unshift({ time: time(1), practice: 1000 })
  assert.equal(withHistory(p, [snapshot(3)]), p)
})
