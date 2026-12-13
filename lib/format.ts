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

export const balance = (value: number, hidden: boolean) => (hidden ? '••••' : money(value))

// Keep very small holdings visible instead of rounding them to zero.
export const quantity = (value: number) =>
  value === 0 ? '0' : value > 0.000001 ? number(value, 8) : value.toPrecision(3)
