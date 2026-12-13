import { chartSamples } from '@/lib/portfolio'

export function Chart({
  values,
  other,
  color = 'var(--accent)',
  label,
}: {
  values: number[]
  other?: number[]
  color?: string
  label: string
}) {
  // Use one scale so both lines can be compared.
  const points = [...values, ...(other || [])]
  const min = Math.min(...points),
    max = Math.max(...points)
  const width = values.length < 2 ? values.length : 45
  if (width < 2) return <div className="nochart">Chart unavailable</div>
  const span = Math.max(max - min, Math.abs(max) * 0.002)
  const y = (v: number) => (max === min ? 44 : 40 - ((v - (min + max) / 2) / span) * 63)
  function line(data: number[], ink: string) {
    return chartSamples(data, width).map((value, i) => {
      const top = y(value)
      const x = 5 + (340 * i) / (width - 1)
      return (
        <g key={i}>
          {!other &&
            Array.from({ length: Math.floor((84 - top) / 5) }, (_, j) => (
              <circle
                key={j}
                cx={x}
                cy={top + 5 + j * 5}
                r="1.6"
                fill={ink}
                opacity={(0.5 * (80 - top - j * 5)) / 80}
              />
            ))}
          <circle
            cx={x}
            cy={top}
            r={i === width - 1 ? 3.6 : 1.72}
            fill={i === width - 1 ? 'white' : ink}
            stroke={ink}
            strokeWidth={i === width - 1 ? 1.9 : 0}
          />
        </g>
      )
    })
  }
  return (
    <svg
      className="chart"
      viewBox="0 0 350 86"
      aria-label={label}
      role="img"
      preserveAspectRatio="none"
    >
      {line(values, color)}
      {other && line(other, '#00996c')}
    </svg>
  )
}
