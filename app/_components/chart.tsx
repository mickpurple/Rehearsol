import { Fragment, useId, useEffect, useRef, useState } from 'react'
import { date, time, money, percent, sinceLabel } from '@/lib/format'
import { chartSamples } from '@/lib/portfolio'
import {
  curvePath,
  timeline,
  lineSegments,
  ranges,
  rangeIndices,
  inspectPoint,
  type Range,
} from '@/lib/timeline'
import { tokenRanges, type TokenRange, type TokenSeries } from '@/lib/token-chart'
import { Change } from './ui'
import { useChart, useTokenChart } from '../_hooks/use-market'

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
function axisLabels(times: number[]) {
  const first = times[0]
  const last = times.at(-1)!
  if (date(first) !== date(last)) return [date(first), date(last)]
  return [time(first), time(first) === time(last) ? 'Latest' : time(last)]
}

type ChartProps = {
  values: (number | undefined)[]
  other?: (number | undefined)[]
  label: string
  times: number[]
  steps?: (number | undefined)[]
  names: string[]
  price?: boolean
  candle?: TokenSeries['candle']
  returns?: boolean
  now: number
}

export type RangeControls = { range: Range; setRange: (range: Range) => void }

export function Chart(props: ChartProps & RangeControls) {
  const { range, setRange } = props
  const window = range === 'All' ? undefined : { start: props.now - ranges[range], end: props.now }
  const { times, values, other, steps, now } = props
  const indices = rangeIndices(times, range, now)
  return (
    <>
      <figure>
        {indices.length ? (
          <Plot
            key={range + props.label}
            {...props}
            window={window}
            times={indices.map((i) => times[i])}
            values={indices.map((i) => values[i])}
            other={other && indices.map((i) => other[i])}
            steps={indices.map((i) => steps?.[i])}
          />
        ) : (
          <p className="nochart">No observations in this range</p>
        )}
      </figure>
      <RangeButtons options={Object.keys(ranges) as Range[]} range={range} select={setRange} />
    </>
  )
}

function RangeButtons<T extends string>({
  options,
  range,
  select,
}: {
  options: T[]
  range: T
  select: (value: T) => void
}) {
  return (
    <div className="chartRanges" role="group" aria-label="Chart range">
      {options.map((item) => (
        <button key={item} aria-pressed={range === item} onClick={() => select(item)}>
          {item}
        </button>
      ))}
    </div>
  )
}

export function TokenChart({
  mint,
  symbol,
  retry,
  usd,
  now,
}: {
  mint: string
  symbol: string
  usd?: number
  now: number
  retry: number
}) {
  const [range, setRange] = useState<TokenRange>('1H')
  const [attempt, setAttempt] = useState(0)
  const series = useTokenChart(mint, range, retry + attempt)
  // The latest response may arrive between market clock ticks.
  const end = Math.max(now, series?.points.at(-1)?.[0] ?? now)
  const start = end - tokenRanges[range].duration
  const points = series?.points.filter(([time]) => time >= start) ?? []
  const first = points[0]
  return (
    <>
      {usd !== undefined && (
        <div className="intro">
          {series === undefined ? (
            'Checking change…'
          ) : series && points.length > 1 ? (
            <>
              <Change value={((usd - first[1]) / first[1]) * 100} />
              {first[0] - start <= series.step ? range : sinceLabel(first[0], end)}
            </>
          ) : (
            range + ' change unavailable'
          )}
        </div>
      )}
      <figure>
        {series === undefined ? (
          <div className="nochart" role="status">
            Loading chart…
          </div>
        ) : !series ? (
          <button className="nochart" onClick={() => setAttempt((n) => n + 1)}>
            Chart unavailable · Retry
          </button>
        ) : !points.length ? (
          <p className="nochart">No prices in this range</p>
        ) : (
          <Plot
            key={range}
            label={symbol + ' price · ' + range}
            names={[symbol]}
            price
            candle={series.candle}
            window={{ start, end }}
            times={points.map(([time]) => time)}
            values={points.map(([, usd]) => usd)}
            steps={points.map(() => series.step)}
          />
        )}
      </figure>
      <RangeButtons
        options={Object.keys(tokenRanges) as TokenRange[]}
        range={range}
        select={setRange}
      />
    </>
  )
}

export function ChartGradient({ id, height }: { id: string; height: number }) {
  return (
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={height}>
        <stop stopColor="currentColor" stopOpacity="0.3" />
        <stop offset="1" stopColor="currentColor" stopOpacity="0" />
      </linearGradient>
    </defs>
  )
}

function Plot({
  values,
  other,
  label,
  times,
  steps,
  names,
  returns,
  price,
  candle,
  window,
}: Omit<ChartProps, 'now'> & { window?: { start: number; end: number } }) {
  const [cursor, setCursor] = useState<number | null>()
  const [start, end] =
    window && window.end - window.start <= ranges['1H']
      ? [time(window.start), time(window.end)]
      : axisLabels(window ? [window.start, window.end] : times)
  // A missing five-minute price should leave a break even on the shortest range.
  const segments = timeline(times, steps, price ? 90_000 : undefined, window)
  const primary = values.filter((value) => value !== undefined)
  const gradient = useId()
  // Both comparison lines share the same scale.
  const available = other?.filter((value) => value !== undefined)
  const hasGaps =
    segments.length > 1 || primary.length !== values.length || available?.length !== other?.length
  const y = scale(available ? [...primary, ...available] : primary, 5, other ? 77 : 62)
  function line(data: (number | undefined)[], series: 'practiceLine' | 'watchLine') {
    const lines = lineSegments(segments, data)
    const markers = lines.filter((segment, i) => segment.length === 1 || i === lines.length - 1)
    return {
      paths: (
        <g className={series}>
          {lines.map((segment) => {
            if (segment.length === 1) return null
            const first = segment[0]
            const points: [number, number][] = segment.map(({ value, x }) => [
              4 + x * 338,
              y(value),
            ])
            const d = curvePath(points)
            return (
              <Fragment key={first.index}>
                {series === 'practiceLine' && (
                  <path
                    className="chartArea"
                    d={d + ` V84 H${points[0][0]} Z`}
                    fill={`url(#${gradient})`}
                  />
                )}
                <path className="trend" d={d} />
              </Fragment>
            )
          })}
        </g>
      ),
      dots: (
        <g className={series}>
          {markers.map((segment) => {
            const end = segment.at(-1)!
            return <circle key={end.index} cx={4 + end.x * 338} cy={y(end.value)} r="3.5" />
          })}
        </g>
      ),
    }
  }
  const mainLine = line(values, 'practiceLine')
  const comparison = other && line(other, 'watchLine')
  const last = values.length - 1
  // An archive response or a rolling range can shift every index.
  const selected = cursor != null ? times.indexOf(cursor) : -1
  const index = selected < 0 ? last : selected
  const display = (value: number) => (returns ? percent(value - 1, 1) : money(value, price))
  const period =
    candle === '5min'
      ? '5 min starting '
      : candle === 'hour'
        ? 'Hour starting '
        : candle === 'day'
          ? 'Day starting '
          : ''
  const stamp =
    period +
    new Date(times[index]).toLocaleString([], {
      dateStyle: 'medium',
      timeStyle: 'medium',
    })
  const practice = values[index]
  const reading = [
    names[0] +
      (candle ? ' close ' : ' ') +
      (practice === undefined ? 'unavailable' : display(practice)),
  ]
  const benchmark = other?.[index]
  if (other)
    reading.push(names[1] + ' ' + (benchmark === undefined ? 'unavailable' : display(benchmark)))
  function inspect(event: React.PointerEvent<HTMLDivElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const position = inspectPoint(segments, (event.clientX - left) / width)
    setCursor(position === undefined ? null : times[position])
  }
  const point = selected >= 0 ? segments.flat().find((p) => p.index === index) : undefined
  return (
    <>
      <div className="chartPlot">
        {window && segments[0][0].x > 0.6 && (
          <span className="chartStart">
            First reading
            <br />
            {date(times[0])} · {time(times[0])}
          </span>
        )}
        <svg
          className="chart"
          viewBox="0 0 346 84"
          aria-label={hasGaps ? label + '. Some periods have missing values.' : label}
          role="img"
          preserveAspectRatio="none"
        >
          <ChartGradient id={gradient} height={84} />
          {mainLine.paths}
          {comparison?.paths}
          {mainLine.dots}
          {comparison?.dots}
          {point && (
            <g>
              <line
                x1={4 + 338 * point.x}
                x2={4 + 338 * point.x}
                y1="0"
                y2="84"
                stroke="currentColor"
                strokeDasharray="3 2"
              />
              {practice !== undefined && <circle cx={4 + 338 * point.x} cy={y(practice)} r="3.5" />}
              {benchmark !== undefined && (
                <g className="watchLine">
                  <circle cx={4 + 338 * point.x} cy={y(benchmark)} r="3.5" />
                </g>
              )}
            </g>
          )}
        </svg>
        <div
          className="chartCursor"
          role="slider"
          tabIndex={0}
          aria-label={'Inspect ' + label}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={index}
          aria-valuetext={cursor === null ? 'No observation here' : [stamp, ...reading].join(', ')}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            inspect(event)
          }}
          onPointerMove={inspect}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible'))
              setCursor(undefined)
          }}
          onPointerCancel={() => setCursor(undefined)}
          onFocus={(event) => {
            if (event.currentTarget.matches(':focus-visible')) setCursor(times[index])
          }}
          onBlur={() => setCursor(undefined)}
          onKeyDown={(event) => {
            const move: Record<string, number> = {
              ArrowLeft: index - 1,
              ArrowDown: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index + 1,
              Home: 0,
              End: last,
            }
            if (event.key === 'Escape') setCursor(undefined)
            else if (Object.hasOwn(move, event.key)) {
              event.preventDefault()
              setCursor(times[Math.max(0, Math.min(last, move[event.key]))])
            }
          }}
        />
      </div>
      <figcaption>
        {cursor === null ? (
          <span>No observation here</span>
        ) : other && !last && !point && !window ? (
          <span>{stamp}</span>
        ) : point || (!last && !window) ? (
          <span className="chartReading">
            <span>{stamp}</span>
            {reading.map((text, i) => (
              <b key={i}>{text}</b>
            ))}
          </span>
        ) : (
          <>
            <span>{start}</span>
            {hasGaps && <small>Gaps in data</small>}
            <span>{end}</span>
          </>
        )}
      </figcaption>
    </>
  )
}
