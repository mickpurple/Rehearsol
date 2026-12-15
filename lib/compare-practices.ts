import { currentPrices, valueOf } from './portfolio.ts'
import type { Practice } from './portfolios.ts'
import type { Prices } from './tokens.ts'

// A drawdown measures a decline from an earlier observed high on the same timeline.
function largestDrop(returns: number[]) {
  let peak = 1
  let drop = 0
  for (const change of returns) {
    const value = 1 + change
    peak = Math.max(value, peak)
    drop = Math.max(drop, (peak - value) / peak)
  }
  return drop
}

// An estimated chart point must never set the baseline for a return.
export function comparePractices(
  a: Practice,
  b: Practice,
  prices: Prices,
  now: number,
  from = -Infinity,
) {
  if (a.id === b.id || a.pendingUSD || b.pendingUSD) return
  const marks = currentPrices(prices, now)
  const left = valueOf(a.holdings, marks)
  const right = valueOf(b.holdings, marks)
  if (left.missing || right.missing || !left.total || !right.total) return

  const other = new Map(b.ticks.map((tick) => [tick.time, tick]))
  const paired = a.ticks.flatMap(({ time, practice, step, estimatedXO }) => {
    const peer = other.get(time)
    if (!peer || !(peer.practice > 0) || !(practice > 0)) return []
    return [
      {
        time,
        practice,
        peer: peer.practice,
        step,
        estimatedXO: estimatedXO || peer.estimatedXO,
        reconstructed: estimatedXO !== undefined || peer.estimatedXO !== undefined,
      },
    ]
  })
  const last = paired.findLast((p) => !p.reconstructed)
  // Keep the range controls available when the last shared mark predates the window.
  // The chart filters that single mark out and the headline waits for a pair.
  const first = paired.find((p) => !p.reconstructed && p.time >= from) ?? last
  // Avoid mixing a post-trade balance with a pre-trade chart.
  if (!first || last?.practice !== left.total || last.peer !== right.total) return
  const points = paired
    .slice(paired.indexOf(first), paired.indexOf(last) + 1)
    .map(({ time, practice, peer, step, estimatedXO }) => ({
      time,
      step,
      estimatedXO,
      left: (practice - first.practice) / first.practice,
      right: (peer - first.peer) / first.peer,
    }))
  const measured = points.filter((p) => !p.estimatedXO)
  const result = points.at(-1)!
  const allocations = [...new Set([...Object.keys(a.holdings), ...Object.keys(b.holdings)])]
    .filter((mint) => a.holdings[mint] || b.holdings[mint])
    .map((mint) => {
      const firstShare = ((a.holdings[mint] ?? 0) * marks[mint].usd) / left.total
      const secondShare = ((b.holdings[mint] ?? 0) * marks[mint].usd) / right.total
      return { mint, left: firstShare, right: secondShare, gap: Math.abs(firstShare - secondShare) }
    })
    .sort((a, b) => b.gap - a.gap)
  return {
    points,
    first,
    result,
    allocations,
    delta: result.left - result.right,
    leftDrop: largestDrop(measured.map((p) => p.left)),
    rightDrop: largestDrop(measured.map((p) => p.right)),
    left: left.total,
    right: right.total,
  }
}

export type PracticeComparison = NonNullable<ReturnType<typeof comparePractices>>
