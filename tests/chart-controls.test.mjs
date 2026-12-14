import test from 'node:test'
import assert from 'node:assert/strict'
import { rangeIndices, inspectPoint, timeline } from '../lib/timeline.ts'
import { day } from '../lib/history-api.ts'

test('ranges include the boundary and preserve the same indices for both sides', () => {
  const times = [0, 1, 24, 30, 31].map((n) => n * day)
  for (const [range, expected] of [
    ['All', [0, 1, 2, 3, 4]],
    ['30D', [1, 2, 3, 4]],
    ['7D', [2, 3, 4]],
    ['24H', [3, 4]],
  ])
    assert.deepEqual(rangeIndices(times, range, 31 * day), expected)
  assert.deepEqual(rangeIndices(times, '24H', 33 * day), [])
  assert.deepEqual(rangeIndices(times, '24H', 32 * day), [4])
})

test('touch snaps to actual observations on uneven timelines and skips empty intervals', () => {
  const segments = timeline([0, 60000, 240000, 1200000])
  assert.equal(inspectPoint(segments, 0.07), 1)
  assert.equal(inspectPoint(segments, 0.18), 2)
  assert.equal(inspectPoint(segments, 0.5), undefined)
  assert.equal(inspectPoint(segments, 0.99), 3)
})
