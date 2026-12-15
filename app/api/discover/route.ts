import { chain, error, valid } from '@/lib/providers'
import { metadata, jupiterTokens } from '@/lib/market'
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const q = (params.get('q') || '').trim()
  const newest = !q && params.get('category') === 'new'
  if (q.length > 64 || q.length === 1) return error('Enter at least two characters.', 400)
  try {
    if (valid(q)) {
      const row = metadata((await chain('networks/solana/tokens/' + q, 120)).data)
      return Response.json(row ? [row] : [])
    }
    const response = await chain(
      q
        ? 'search/pools?network=solana&include=base_token&query=' + encodeURIComponent(q)
        : newest
          ? 'networks/solana/new_pools?include=base_token'
          : 'networks/solana/trending_pools?include=base_token',
      120,
    )
    const tokens = (response.included || []).map(metadata).filter(Boolean)
    return Response.json(tokens.slice(0, 10))
  } catch (cause) {
    // Trending tokens cannot stand in for newly created pools.
    if (newest) return error('New pools are unavailable. Try again shortly.', 503, cause)
    try {
      return Response.json((await jupiterTokens(q)).slice(0, 10))
    } catch (cause) {
      return error('Market search is temporarily unavailable. Please retry shortly.', 503, cause)
    }
  }
}
