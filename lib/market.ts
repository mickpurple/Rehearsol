import { RateLimit } from './quota.ts'
import { chain, coin, valid, jupiter } from './providers.ts'
import { core, known, type Token, type Prices } from './tokens.ts'
function numeric(v: unknown) {
  return v != null && Number.isFinite(Number(v)) ? Number(v) : null
}
export async function pricesFor(extra: string[]): Promise<Prices> {
  const result: Prices = {}
  let limited: RateLimit | undefined
  function unavailable(error: unknown) {
    if (error instanceof RateLimit) limited = error
    return null
  }
  const list = Array.from(new Set([...core.map((t) => t.mint), ...extra])).sort()
  const chunks = Array.from({ length: Math.ceil(list.length / 30) }, (_, i) =>
    list.slice(i * 30, i * 30 + 30),
  )
  const [standard, ...groups] = await Promise.all([
    coin(
      'simple/price?ids=' +
        core.map((t) => t.id).join(',') +
        '&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true',
    ).catch(unavailable),
    ...chunks.map((group) =>
      chain(
        'simple/networks/solana/token_price/' +
          group.join(',') +
          '?include_24hr_price_change=true&include_24hr_vol=true&include_total_reserve_in_usd=true&include_last_trade_timestamp=true',
      ).catch(unavailable),
    ),
  ])
  for (const mint of list) {
    const onchain = groups.find((g) => g?.data?.attributes?.token_prices?.[mint])
    const a = onchain?.data?.attributes
    const p = standard?.[known[mint]?.id || '']
    const fresh =
      Number.isFinite(p?.usd) &&
      p.usd > 0 &&
      p.last_updated_at * 1000 <= Date.now() + 5000 &&
      p.last_updated_at * 1000 > Date.now() - 5 * 60000
    const usd = fresh ? p.usd : numeric(a?.token_prices?.[mint])
    if (!(usd > 0)) continue
    result[mint] = {
      usd,
      change: numeric(fresh ? p.usd_24h_change : a?.h24_price_change_percentage?.[mint]),
      time: fresh ? p.last_updated_at * 1000 : onchain.fetchedAt || Date.now(),
      source: fresh ? 'CoinGecko' : onchain.source || 'GeckoTerminal',
      liquidity: numeric(a?.total_reserve_in_usd?.[mint]) ?? undefined,
      volume: numeric(a?.h24_volume_usd?.[mint]) ?? undefined,
    }
  }
  // Fill only the gaps left by CoinGecko and GeckoTerminal.
  const missing = list.filter((m) => !result[m])
  const batches = Array.from({ length: Math.ceil(missing.length / 50) }, (_, i) =>
    missing.slice(i * 50, i * 50 + 50),
  )
  await Promise.all(
    batches.map(async (mints) => {
      const alt = await jupiter('price/v3?ids=' + mints.join(',')).catch(unavailable)
      if (!alt) return
      for (const mint of mints) {
        const p = alt.data?.[mint]
        if (!Number.isFinite(p?.usdPrice) || !(p.usdPrice > 0)) continue
        result[mint] = {
          usd: p.usdPrice,
          change: numeric(p.priceChange24h),
          time: alt.fetchedAt,
          source: 'Jupiter',
          liquidity: numeric(p.liquidity) ?? undefined,
        }
      }
    }),
  )
  if (limited && !Object.keys(result).length) throw limited
  return result
}
type Meta = {
  attributes: {
    address: string
    name: string
    symbol: string
    decimals: number
    image_url?: string
  }
}
export function metadata(data: Meta): Token | null {
  const a = data?.attributes
  if (!a || !valid(a.address) || !Number.isInteger(a.decimals) || a.decimals < 0 || a.decimals > 18)
    return null
  const image = a.image_url?.match(
    /^https:\/\/(assets\.geckoterminal\.com|coin-images\.coingecko\.com|static\.datapi\.jup\.ag)\//,
  )
    ? a.image_url
    : undefined
  return (
    known[a.address] ?? {
      mint: a.address,
      name: String(a.name || 'Unknown').slice(0, 38),
      symbol: String(a.symbol || '?').slice(0, 14),
      decimals: a.decimals,
      image,
    }
  )
}
export async function tokenData(ids: string[]) {
  if (!ids.length) return []
  const items = await chain('networks/solana/tokens/multi/' + ids.join(','), 300).catch(() => null)
  if (!items) return (await jupiterTokens(ids.join(','))).filter((t) => ids.includes(t.mint))
  return items.data.map(metadata).filter(Boolean) as Token[]
}

type JupiterToken = { id: string; name: string; symbol: string; decimals: number; icon?: string }
export async function jupiterTokens(q: string): Promise<Token[]> {
  const path = q
    ? 'tokens/v2/search?query=' + encodeURIComponent(q)
    : 'tokens/v2/toptrending/24h?limit=10'
  const { data } = await jupiter(path, 120)
  return (data as JupiterToken[])
    .map((t) =>
      metadata({
        attributes: {
          address: t.id,
          name: t.name,
          symbol: t.symbol,
          decimals: t.decimals,
          image_url: t.icon,
        },
      }),
    )
    .filter((token): token is Token => !!token && (!valid(q) || token.mint === q))
}
