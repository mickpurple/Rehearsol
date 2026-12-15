import test from 'node:test'
import assert from 'node:assert/strict'
import { lineSegments, timeline, timelineBars } from '../lib/timeline.ts'

const minute = 60_000

test('a missing benchmark splits only that line and keeps its time and zero balances', () => {
  const clock = timeline([0, minute, 2 * minute, 3 * minute, 4 * minute])
  const practice = lineSegments(clock, [10, 11, 12, 13, 14])
  const wallet = lineSegments(clock, [0, 1, undefined, 2, 3])
  assert.equal(practice.length, 1)
  assert.equal(practice[0].length, 5)
  assert.equal(wallet[0][0].value, 0)
  assert.deepEqual(
    wallet.map((line) => line.map((p) => p.x)),
    [
      [0, 0.25],
      [0.75, 1],
    ],
  )
  assert.deepEqual(lineSegments(clock, [undefined, undefined, 5, undefined, undefined]), [
    [{ index: 2, x: 0.5, value: 5 }],
  ])
  assert.deepEqual(lineSegments(clock, []), [])
})

test('a real time gap still breaks both lines', () => {
  const clock = timeline([0, minute, 9 * minute, 10 * minute])
  assert.equal(lineSegments(clock, [1, 2, 3, 4]).length, 2)
  assert.equal(lineSegments(clock, [1, undefined, 3, 4]).length, 2)
})

test('irregular observations use elapsed time for both lines and bars', () => {
  const segments = timeline([0, minute, 4 * minute])
  assert.deepEqual(
    segments[0].map((point) => point.x),
    [0, 0.25, 1],
  )
  assert.deepEqual(timelineBars([100, 130, 100], segments, 5), [100, 130, 120, 110, 100])
})

test('a long pause breaks both lines and leaves empty bar slots', () => {
  const segments = timeline([0, minute, 9 * minute, 10 * minute])
  assert.deepEqual(
    segments.map((line) => line.map((p) => p.index)),
    [
      [0, 1],
      [2, 3],
    ],
  )
  assert.deepEqual(timelineBars([1, 2, 7, 8], segments, 11), [
    1,
    2,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    7,
    8,
  ])
})

test('keep isolated samples without drawing a trend through missing history', () => {
  const segments = timeline([0, 10 * minute, 20 * minute])
  assert.equal(segments.length, 3)
  assert.deepEqual(timelineBars([10, 0, 20], segments, 5), [10, null, 0, null, 20])
})

test('a zero duration or reversed clock keeps points within chart bounds', () => {
  const same = timeline([10, 10])
  assert.deepEqual(timelineBars([10, 12], same, 3), [10, 11, 12])
  const reversed = timeline([0, 20, 10, 11])
  const xs = reversed.flat().map((point) => point.x)
  assert.deepEqual(xs, [0, 20 / 21, 20 / 21, 1])
  assert.equal(timelineBars([1, 2, 3, 4], reversed, 34).length, 34)
})

test('a five-minute interval stays connected and retains the full bar design', () => {
  const bars = timelineBars([1, 2], timeline([0, 5 * minute]), 34)
  assert.equal(bars.length, 34)
  assert.ok(bars.every((value) => value >= 1 && value <= 2))
  assert.equal(bars.at(-1), 2)
})
