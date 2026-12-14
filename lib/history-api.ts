// A page contains compact USD vectors in the order of the requested mints.
export type PricePage = {
  rows: [time: number, prices: (number | null)[]][]
  before?: number
}

export const hour = 3_600_000
export const day = 24 * hour
export const interval = 4 * 60_000
export const pageSize = 480
export const mintLimit = 96

export function validList(value: unknown, valid: (mint: string) => boolean): value is string[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= mintLimit &&
    new Set(value).size === value.length &&
    value.every((mint) => typeof mint === 'string' && valid(mint))
  )
}

export function validRange(from: number, before: number) {
  return Number.isSafeInteger(from) && from >= 0 && Number.isSafeInteger(before) && before > from
}
