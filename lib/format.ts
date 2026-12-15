import { gap, ranges, type Range } from './timeline.ts'

export const short = (a: string) => a.slice(0, 5) + '…' + a.slice(-5)
export const number = (n: number, digits = 6) =>
  n.toLocaleString('en-US', { maximumFractionDigits: digits })

// Small token prices need more precision than dollar balances.
export const money = (n: number, price = false) =>
  n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits:
      price && n < 1 ? Math.min(14, Math.max(4, Math.ceil(-Math.log10(n || 1)) + 3)) : 2,
  })

export const date = (n: number) =>
  new Date(n).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

export const time = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

// Name the actual starting mark when only part of a fixed window is available.
export function periodLabel(range: Range, first: number, end: number) {
  if (range === 'All') return 'since start'
  if (first <= end - ranges[range] + gap) return range
  return sinceLabel(first, end)
}

export function sinceLabel(first: number, end: number) {
  return 'since ' + (date(first) === date(end) ? time(first) : date(first) + ' ' + time(first))
}

export const balance = (value: number, hidden: boolean) => (hidden ? '••••' : money(value))

// Keep very small holdings visible instead of rounding them to zero.
export const quantity = (value: number) =>
  value === 0 ? '0' : value > 0.000001 ? number(value, 8) : value.toPrecision(3)

// Use the same sign and precision across portfolio and comparison views.
export function signedMoney(value?: number) {
  if (value === undefined) return '—'
  if (Math.abs(value) < 0.005) return '$0.00'
  return (value > 0 ? '+' : '') + money(value)
}

export function percent(value: number, start: number) {
  if (!(start > 0)) return '—'
  const result = (value / start) * 100
  if (Math.abs(result) < 0.005) return '0.00%'
  return (result > 0 ? '+' : '') + number(result, 2) + '%'
}
