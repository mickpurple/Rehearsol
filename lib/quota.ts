// Server-only budgets count outbound attempts, including fallbacks. Never key by
// address, search, IP, or other user data. Windows align to UTC seconds, minutes and days.
const limits = {
  coingecko: [60, 3000],
  geckoTerminal: [25, 3000],
  jupiter: [60, 5000],
  rpc: [90, 5000],
  helius: [12, 250, 2],
  mentor: [20, 200],
  tracker: [120, 10000],
} as const
export type Provider = keyof typeof limits
type Env = Record<string, string | undefined>
const minute = 60_000
const day = 86_400_000

export class RateLimit extends Error {
  retryAfter: number
  constructor(seconds: number) {
    super('Request limit reached. Try again later.')
    this.retryAfter = seconds
  }
}

// Check all caps before incrementing any. The hash tag keeps the keys together.
export const reserveScript = `
for i=1,#KEYS do
  if tonumber(redis.call('GET',KEYS[i]) or '0') >= tonumber(ARGV[i]) then return i end
end
for i=1,#KEYS do
  if redis.call('INCR',KEYS[i]) == 1 then redis.call('EXPIRE',KEYS[i],ARGV[i+#KEYS]) end
end
return 0`

export function createQuota() {
  const counts = new Map<Provider, { minute: number; day: number; burst: number; total: number }>()
  const seconds = new Map<Provider, { window: number; count: number }>()
  const paused = new Map<Provider, number>()

  function pause(service: Provider, seconds: number) {
    paused.set(service, Math.max(paused.get(service) ?? 0, Date.now() + seconds * 1000))
  }

  async function reserve(service: Provider, env: Env = process.env) {
    const now = Date.now()
    const wait = (paused.get(service) ?? 0) - now
    if (wait > 0) throw new RateLimit(Math.ceil(wait / 1000))
    const m = Math.floor(now / minute),
      d = Math.floor(now / day)
    const [burst, total, perSecond] = limits[service]
    const current = counts.get(service) ?? { minute: m, day: d, burst: 0, total: 0 }
    if (current.minute !== m) {
      current.minute = m
      current.burst = 0
    }
    if (current.day !== d) {
      current.day = d
      current.total = 0
    }
    const retry = (period: number) => Math.ceil((period - (now % period)) / 1000)
    if (current.total >= total) throw new RateLimit(retry(day))
    if (current.burst >= burst) throw new RateLimit(retry(minute))
    const second = Math.floor(now / 1000)
    if (perSecond) {
      const recent = seconds.get(service)
      const count = recent?.window === second ? recent.count : 0
      if (count >= perSecond) throw new RateLimit(1)
      seconds.set(service, { window: second, count: count + 1 })
    }
    current.burst++
    current.total++
    counts.set(service, current)

    const url = env.UPSTASH_REDIS_REST_URL
    const token = env.UPSTASH_REDIS_REST_TOKEN
    if (!url && !token && env.REQUIRE_SHARED_QUOTA !== 'true') return
    try {
      if (!url || !token) throw Error()
      const origin = new URL(url)
      if (
        origin.protocol !== 'https:' ||
        !origin.hostname.endsWith('.upstash.io') ||
        origin.username ||
        origin.password
      )
        throw Error()
      const key = 'rehearsol:{' + service + '}:'
      const response = await fetch(origin.origin, {
        method: 'POST',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(850),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify([
          'EVAL',
          reserveScript,
          perSecond ? 3 : 2,
          key + 'm' + m,
          key + 'd' + d,
          ...(perSecond ? [key + 's' + second] : []),
          burst,
          total,
          ...(perSecond ? [perSecond] : []),
          120,
          172800,
          ...(perSecond ? [2] : []),
        ]),
      })
      if (!response.ok) throw Error()
      const { result } = await response.json()
      if (result === 0) return
      if (perSecond && result === 3) throw new RateLimit(1)
      if (result === 1 || result === 2) throw new RateLimit(retry(result === 1 ? minute : day))
      throw Error()
    } catch (error) {
      // Never silently bypass a configured shared budget during an outage.
      const limited = error instanceof RateLimit ? error : new RateLimit(5)
      pause(service, limited.retryAfter)
      throw limited
    }
  }
  return { reserve, pause }
}
export const quota = createQuota()
