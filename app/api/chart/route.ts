import { chain, coin, error, valid } from '@/lib/providers'
import { known } from '@/lib/tokens'
export async function GET(req: Request) {
  const mint = new URL(req.url).searchParams.get('mint') || ''
  if (!valid(mint)) return error('Invalid mint.', 400)
  const id = known[mint]?.id
  if (id)
    try {
      const { prices } = await coin('coins/' + id + '/market_chart?vs_currency=usd&days=1', 300)
      if (prices?.length) return Response.json(prices.map((p: number[]) => p[1]))
    } catch {}
  try {
    const pool = (await chain('networks/solana/tokens/' + mint + '/pools', 300)).data[0]
    const address = pool.attributes.address
    if (!valid(address)) throw Error()
    const side = pool.relationships.base_token.data.id === 'solana_' + mint ? 'base' : 'quote'
    const series = await chain(
      'networks/solana/pools/' + address + '/ohlcv/hour?limit=24&token=' + side,
      300,
    )
    return Response.json(
      series.data.attributes.ohlcv_list
        .slice()
        .reverse()
        .map((p: number[]) => p[4]),
    )
  } catch {
    return error('Chart unavailable.')
  }
}
