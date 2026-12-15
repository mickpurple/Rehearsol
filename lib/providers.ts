import { quota, RateLimit, type Provider } from './quota.ts'
import bs58 from 'bs58'
const cache = new Map<string, { until: number; value: Promise<unknown> }>()
export async function cached<T>(key: string, seconds: number, get: () => Promise<T>): Promise<T> {
  const prev = cache.get(key)
  if (prev && prev.until > Date.now()) return prev.value as Promise<T>
  if (cache.size >= 300) cache.delete(cache.keys().next().value!)
  const value = get()
  cache.set(key, { until: Date.now() + seconds * 1000, value })
  try {
    return await value
  } catch (err) {
    if (cache.get(key)?.value === value) cache.delete(key)
    throw err
  }
}
export function valid(address: string) {
  try {
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && bs58.decode(address).length === 32
  } catch {
    return false
  }
}
// The longest chart path makes five sequential attempts. The deadline includes quota checks.
export async function read(service: Provider, url: string, init: RequestInit = {}, timeout = 2800) {
  const signal = AbortSignal.timeout(timeout)
  await quota.reserve(service)
  const r = await fetch(url, {
    ...init,
    cache: 'no-store',
    signal,
    redirect: 'error',
  })
  if (!r.ok) {
    await r.body?.cancel()
    if (r.status === 429) {
      const seconds = Math.max(1, Math.min(3600, Number(r.headers.get('Retry-After')) || 60))
      quota.pause(service, seconds)
      throw new RateLimit(seconds)
    }
    throw Error('Data provider unavailable')
  }
  return r.json()
}
const key = process.env.COINGECKO_API_KEY
const pro = key && process.env.COINGECKO_PLAN !== 'demo'
const cg = (path: string) =>
  read('coingecko', 'https://' + (pro ? 'pro-api' : 'api') + '.coingecko.com/api/v3/' + path, {
    headers: key ? { [pro ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key']: key } : {},
  })
export function coin(path: string, ttl = 60) {
  return cached('cg:' + path, ttl, () => cg(path))
}
export function chain(path: string, ttl = 60) {
  return cached('gt:' + path, ttl, async () => {
    if (key)
      try {
        return { ...(await cg('onchain/' + path)), source: 'CoinGecko', fetchedAt: Date.now() }
      } catch {}
    return {
      ...(await read('geckoTerminal', 'https://api.geckoterminal.com/api/v2/' + path)),
      fetchedAt: Date.now(),
    }
  })
}
export function error(message: string, status = 503, cause?: unknown) {
  if (cause instanceof RateLimit)
    return Response.json(
      { error: cause.message },
      {
        status: 429,
        headers: { 'Retry-After': String(cause.retryAfter), 'Cache-Control': 'no-store' },
      },
    )
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function jupiter(path: string, ttl = 60) {
  const apiKey = process.env.JUPITER_API_KEY
  return cached('jup:' + path, ttl, async () => ({
    fetchedAt: Date.now(),
    data: await read('jupiter', 'https://api.jup.ag/' + path, {
      headers: apiKey ? { 'x-api-key': apiKey } : {},
    }),
  }))
}

// Apply the same limit to chunked bodies. Never echo request data in failures.
export async function jsonBody(req: Request, limit = 8192) {
  if (req.headers.get('sec-fetch-site') === 'cross-site') return error('Request blocked.', 403)
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return error('Expected JSON.', 415)
  if (Number(req.headers.get('content-length')) > limit) return error('Request too large.', 413)
  const reader = req.body?.getReader()
  if (!reader) return error('Expected JSON.', 400)
  try {
    const data = new Uint8Array(limit)
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > limit) {
        void reader.cancel().catch(() => {})
        return error('Request too large.', 413)
      }
      data.set(value, size)
      size += value.length
    }
    const body = JSON.parse(new TextDecoder().decode(data.subarray(0, size)))
    if (body && typeof body === 'object' && !Array.isArray(body))
      return body as Record<string, unknown>
  } catch {}
  return error('Invalid JSON.', 400)
}
