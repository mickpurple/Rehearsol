import { useEffect, useRef, useState } from 'react'
import { date, time } from '@/lib/format'
import { chartSamples } from '@/lib/portfolio'
import { timeline, timelineBars } from '@/lib/timeline'
import { useChart } from '../_hooks/use-market'

// Keep a flat price flat and avoid magnifying very small changes.
function scale(values: number[], top: number, bottom: number) {
  if (values.length < 2) return () => (top + bottom) / 2
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = Math.max(max - min, Math.abs(max) * 0.002)
  return (value: number) =>
    (top + bottom) / 2 - (span ? ((value - (min + max) / 2) / span) * (bottom - top) : 0)
}

export function Sparkline({ mint, retry }: { mint: string; retry: number }) {
  // Only request history for market rows that are on screen.
  const ref = useRef<SVGSVGElement>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  const values = useChart(visible ? mint : undefined, retry)
  const samples = values && values.length > 1 ? chartSamples(values, 18) : []
  const y = scale(samples, 3, 27)
  // Round the joins without extending the line beyond its samples.
  const path = samples
    .map((value, i) => {
      const x = 2 + i * 5
      return i
        ? ['C', x - 2, y(samples[i - 1]), x - 2, y(value), x, y(value)].join(' ')
        : 'M2 ' + y(value)
    })
    .join(' ')
  return (
    <svg ref={ref} className="sparkline" aria-hidden viewBox="0 0 89 30" preserveAspectRatio="none">
      {path && <path d={path} />}
    </svg>
  )
}

// A short practice session can have both observations on the same day.
function axisLabels(times?: number[]) {
  if (!times) return ['24h ago', 'Now']
  const first = times[0]
  const last = times.at(-1)!
  if (date(first) !== date(last)) return [date(first), date(last)]
  return [time(first), time(first) === time(last) ? 'Latest' : time(last)]
}

export function Chart({
  values,
  other,
  label,
  times,
}: {
  values: number[]
  other?: number[]
  label: string
  times?: number[]
}) {
  const [start, end] = axisLabels(times)
  const segments = times ? timeline(times) : []
  const gaps = Math.max(0, segments.length - 1)
  const gapLabel = gaps > 0 ? gaps + (gaps === 1 ? ' data gap' : ' data gaps') : ''
  const bars = other ? [] : times ? timelineBars(values, segments, 34) : chartSamples(values, 34)
  // Both comparison lines share the same scale. Single series use rounded bars.
  const y = scale(other ? [...values, ...other] : values, 5, other ? 77 : 62)
  function line(data: number[], series: string) {
    return (
      <g className={series}>
        {segments.map((segment) => {
          const first = segment[0]
          if (segment.length === 1)
            return (
              <circle key={first.index} cx={4 + first.x * 338} cy={y(data[first.index])} r="3.5" />
            )
          return (
            <polyline
              key={first.index}
              points={segment.map(({ index, x }) => [4 + x * 338, y(data[index])]).join(' ')}
            />
          )
        })}
        {segments.at(-1)?.length !== 1 && <circle cx="342" cy={y(data.at(-1)!)} r="3.5" />}
      </g>
    )
  }
  return (
    <figure>
      <svg
        className="chart"
        viewBox="0 0 346 84"
        aria-label={gapLabel ? label + ', ' + gapLabel : label}
        role="img"
        preserveAspectRatio="none"
      >
        {other ? (
          <>
            {line(other, 'watchLine')}
            {line(values, 'practiceLine')}
          </>
        ) : (
          bars.map((value, i) =>
            value === null ? null : (
              <rect
                key={i}
                x={i * 10.25}
                y={y(value)}
                width={i === 33 ? 7.5 : 6.5}
                height={84 - y(value)}
                rx="3.25"
              />
            ),
          )
        )}
      </svg>
      <figcaption>
        <span>{start}</span>
        {gapLabel && <span>{gapLabel}</span>}
        <span>{end}</span>
      </figcaption>
    </figure>
  )
}
