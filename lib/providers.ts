import bs58 from 'bs58'
const cache = new Map<string, { until: number; value: Promise<unknown> }>()
export async function cached<T>(key: string, seconds: number, get: () => Promise<T>): Promise<T> {
  const prev = cache.get(key)
  if (prev && prev.until > Date.now()) return prev.value as Promise<T>
  if (cache.size > 300) cache.delete(cache.keys().next().value!)
  const value = get()
  cache.set(key, { until: Date.now() + seconds * 1000, value })
  try {
    return await value
  } catch (err) {
    cache.delete(key)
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
export async function read(url: string, init: RequestInit = {}) {
  const r = await fetch(url, {
    ...init,
    cache: 'no-store',
    signal: AbortSignal.timeout(8500),
    redirect: 'error',
  })
  if (!r.ok) throw Error('Data provider unavailable')
  return r.json()
}
const key = process.env.COINGECKO_API_KEY
const pro = key && process.env.COINGECKO_PLAN !== 'demo'
const cg = (path: string) =>
  read('https://' + (pro ? 'pro-api' : 'api') + '.coingecko.com/api/v3/' + path, {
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
      ...(await read('https://api.geckoterminal.com/api/v2/' + path)),
      fetchedAt: Date.now(),
    }
  })
}
export function error(message: string, status = 503) {
  return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } })
}

export function jupiter(path: string, ttl = 60) {
  const apiKey = process.env.JUPITER_API_KEY
  return cached('jup:' + path, ttl, async () => ({
    fetchedAt: Date.now(),
    data: await read('https://api.jup.ag/' + path, {
      headers: apiKey ? { 'x-api-key': apiKey } : {},
    }),
  }))
}
