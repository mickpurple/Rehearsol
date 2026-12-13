// Price updates normally arrive every 65 seconds. Leave a break after five minutes.
const gap = 5 * 60_000

type Position = { index: number; x: number }

// Both portfolios must use the same clock, even when updates arrive unevenly.
export function timeline(times: number[]) {
  const segments: Position[][] = []
  // If the device clock moves backwards, keep observations in recording order.
  const elapsed = [0]
  for (let i = 1; i < times.length; i++)
    elapsed.push(elapsed[i - 1] + Math.max(0, times[i] - times[i - 1]))
  const duration = elapsed.at(-1)!
  for (let index = 0; index < times.length; index++) {
    if (index === 0 || times[index] - times[index - 1] > gap) segments.push([])
    const x = duration > 0 ? elapsed[index] / duration : index / Math.max(1, times.length - 1)
    segments.at(-1)!.push({ index, x })
  }
  return segments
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
