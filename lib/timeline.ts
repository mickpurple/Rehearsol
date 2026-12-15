import type { Tick } from './portfolio.ts'

// Price updates normally arrive every 65 seconds. Leave a break after five minutes.
export const gap = 5 * 60_000

type Position = { index: number; x: number }

// Both portfolios must use the same clock, even when updates arrive unevenly.
export function timeline(
  times: number[],
  steps?: (number | undefined)[],
  tolerance = gap,
  window?: { start: number; end: number },
) {
  const segments: Position[][] = []
  // If the device clock moves backwards, keep observations in recording order.
  const elapsed = [0]
  for (let i = 1; i < times.length; i++)
    elapsed.push(elapsed[i - 1] + Math.max(0, times[i] - times[i - 1]))
  const duration = elapsed.at(-1)!
  for (let index = 0; index < times.length; index++) {
    // Allow for the expected interval of archived samples and token charts.
    const step = Math.max(steps?.[index] ?? 0, steps?.[index - 1] ?? 0)
    if (index === 0 || times[index] - times[index - 1] > step + tolerance) segments.push([])
    const x = window
      ? Math.min(1, Math.max(0, (times[index] - window.start) / (window.end - window.start)))
      : duration > 0
        ? elapsed[index] / duration
        : index / Math.max(1, times.length - 1)
    segments.at(-1)!.push({ index, x })
  }
  return segments
}

// Split a line at missing values without moving its points on the shared time axis.
export function lineSegments(segments: Position[][], values: (number | undefined)[]) {
  type Point = Position & { value: number }
  const lines: Point[][] = []
  for (const segment of segments) {
    let line: Point[] | undefined
    for (const point of segment) {
      const value = values[point.index]
      if (value === undefined) {
        line = undefined
        continue
      }
      if (!line) {
        line = []
        lines.push(line)
      }
      line.push({ ...point, value })
    }
  }
  return lines
}

// Draw one continuous segment at a time. Short Bézier handles soften corners.
// Limiting each tangent to the gentler adjacent slope prevents invented peaks.
export function curvePath(points: [number, number][]) {
  if (!points.length) return ''
  const slopes = points.slice(1).map(([x, y], i) => {
    const [prevX, prevY] = points[i]
    return x > prevX ? (y - prevY) / (x - prevX) : 0
  })
  function tangent(i: number) {
    const left = slopes[i - 1] ?? slopes[i]
    const right = slopes[i] ?? left
    if (left * right <= 0) return 0
    return Math.sign(left) * Math.min(Math.abs(left), Math.abs(right))
  }
  let path = 'M' + points[0]
  for (let i = 1; i < points.length; i++) {
    const [a, b] = points[i - 1]
    const [x, y] = points[i]
    const handle = (x - a) * 0.2
    path += ` C${a + handle},${b + handle * tangent(i - 1)} ${x - handle},${y - handle * tangent(i)} ${x},${y}`
  }
  return path
}

// Fill the existing bar slots only between observations in the same segment.
export function timelineBars(values: number[], segments: Position[][], count: number) {
  const bars = Array<number | null>(count).fill(null)
  for (const segment of segments) {
    let previous = segment[0]
    for (const point of segment) {
      const left = previous.x * (count - 1)
      const right = point.x * (count - 1)
      for (let slot = Math.ceil(left); slot < right; slot++) {
        const fraction = (slot - left) / (right - left)
        bars[slot] = values[previous.index] * (1 - fraction) + values[point.index] * fraction
      }
      // Keep isolated observations visible even when they fall between slots.
      if (point === segment[0] || point === segment.at(-1))
        bars[Math.round(right)] = values[point.index]
      previous = point
    }
  }
  return bars
}

const day = 86_400_000
export const ranges = { '1H': day / 24, '24H': day, '7D': 7 * day, '30D': 30 * day, All: Infinity }
export type Range = keyof typeof ranges

// Align a fresh chart to its latest observation. Leave stale history in the past.
export function rangeEnd(ticks: Tick[], now: number) {
  const latest = ticks.at(-1)?.time
  return latest !== undefined && Math.abs(now - latest) < gap ? latest : now
}

// Reconstructed chart prices and wallet estimates never set a headline.
// A single measured point has no period change yet.
export function periodStart(
  ticks: Tick[],
  range: Range,
  end: number,
  benchmark?: 'wallet' | 'held',
) {
  const measured = (t: Tick) =>
    t.estimatedXO === undefined &&
    (!benchmark || t[benchmark] !== undefined) &&
    t.time >= end - ranges[range] &&
    t.time <= end
  const first = ticks.find(measured)
  const last = ticks.findLast(measured)
  if (first && last && first.time < last.time) return first
}

// One index list keeps both sides and their archive intervals aligned.
export function rangeIndices(times: number[], range: Range, now: number) {
  return times.flatMap((time, i) =>
    time >= now - ranges[range] && (range === 'All' || time <= now) ? [i] : [],
  )
}

// Snap to an observation in the segment under the pointer. Leave the
// middle of a gap empty, with a small hit area for isolated points.
export function inspectPoint(segments: Position[][], x: number) {
  let closest: Position | undefined
  let distance = Infinity
  for (const segment of segments) {
    if (x < segment[0].x - 0.035 || x > segment.at(-1)!.x + 0.035) continue
    for (const point of segment) {
      const delta = Math.abs(point.x - x)
      if (delta <= distance) {
        closest = point
        distance = delta
      }
    }
  }
  return closest?.index
}
