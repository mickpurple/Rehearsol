import test from 'node:test'
import assert from 'node:assert/strict'
import {
  curvePath,
  initialRange,
  rangeIndices,
  inspectPoint,
  timeline,
  rangeEnd,
  periodStart,
  ranges,
} from '../lib/timeline.ts'
import { day } from '../lib/history-api.ts'

test('comparison curves pass through readings without overshooting steep or flat intervals', () => {
  const points = [
    [0, 0],
    [1, 10],
    [20, 11],
    [21, 2],
    [21, 8],
    [25, 8],
  ]
  const [start, ...curves] = curvePath(points).split(' C')
  assert.equal(start, 'M0,0')
  assert.equal(curves.length, points.length - 1)
  curves.forEach((curve, i) => {
    const [a, b, c, d, x, y] = curve.split(/[ ,]/).map(Number)
    const [prevX, prevY] = points[i]
    assert.deepEqual([x, y], points[i + 1])
    assert(prevX <= a && a <= c && c <= x)
    assert(prevY < y ? prevY <= b && b <= d && d <= y : prevY >= b && b >= d && d >= y)
  })
})

test('portfolio ranges start on All until readings span a full hour', () => {
  const start = { time: day }
  assert.equal(initialRange([]), 'All')
  assert.equal(initialRange([start]), 'All')
  assert.equal(initialRange([start, { time: day + ranges['1H'] - 1 }]), 'All')
  assert.equal(initialRange([start, { time: day + ranges['1H'] }]), '1H')
  assert.equal(initialRange([start, { time: day * 2 }]), '1H')
})

test('ranges include the boundary and preserve the same indices for both sides', () => {
  const times = [0, 1, 24, 30, 31].map((n) => n * day)
  for (const [range, expected] of [
    ['All', [0, 1, 2, 3, 4]],
    ['30D', [1, 2, 3, 4]],
    ['7D', [2, 3, 4]],
    ['24H', [3, 4]],
    ['1H', [4]],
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

test('fixed axes reserve empty time before the first reading, including a singleton', () => {
  const end = day,
    start = end - ranges['1H']
  const segments = timeline([end - 120000, end], undefined, undefined, { start, end })
  assert.equal(segments[0][0].x, 58 / 60)
  assert.equal(segments[0][1].x, 1)
  assert.equal(inspectPoint(segments, 0.5), undefined)
  assert.equal(timeline([end], undefined, undefined, { start, end })[0][0].x, 1)
  assert.equal(rangeEnd([{ time: end }], end + 60000), end)
  assert.equal(rangeEnd([{ time: end }], end + 600000), end + 600000)
})

test('period changes start with actual readings shared by the selected benchmark', () => {
  const ticks = [
    { time: 0, practice: 77, wallet: 55 },
    { time: day - 3600000, practice: 80, wallet: 50, estimatedXO: true },
    { time: day - 3500000, practice: 90, wallet: 70, estimatedXO: false },
    { time: day - 3300000, practice: 92 },
    { time: day - 2400000, practice: 98, wallet: 0 },
    { time: day, practice: 103, wallet: 100, held: 80 },
  ]
  assert.equal(periodStart(ticks, '1H', day), ticks[3])
  assert.equal(periodStart(ticks, '1H', day, 'wallet'), ticks[4])
  assert.equal(periodStart(ticks, '1H', day, 'held'), undefined)
  assert.equal(periodStart(ticks, '24H', day, 'wallet'), ticks[0])
})
