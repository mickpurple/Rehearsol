import { chain, coin, error, valid } from '@/lib/providers'
import {
  chartQuery,
  tokenRanges,
  tokenSeries,
  type TokenRange,
  type TokenSeries,
} from '@/lib/token-chart'
import { known } from '@/lib/tokens'

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams
  const mint = params.get('mint') || ''
  if (!valid(mint)) return error('Invalid mint.', 400)
  const range = params.get('range') ?? '24H'
  if (!Object.hasOwn(tokenRanges, range)) return error('Invalid chart range.', 400)
  const selected = range as TokenRange
  const query = chartQuery(selected)
  // List previews share the same upstream 24H request but only need prices.
  const respond = (series: TokenSeries) =>
    Response.json(params.has('range') ? series : series.points.map(([, usd]) => usd))
  const id = known[mint]?.id
  if (id)
    try {
      const { prices } = await coin(
        'coins/' + id + '/market_chart?vs_currency=usd&' + query.coin,
        query.ttl,
      )
      const series = tokenSeries(prices, selected, false, Date.now())
      if (series.points.length) return respond(series)
    } catch {}
  try {
    const pool = (await chain('networks/solana/tokens/' + mint + '/pools', 300)).data[0]
    const address = pool.attributes.address
    if (!valid(address)) throw Error()
    const side = pool.relationships.base_token.data.id === 'solana_' + mint ? 'base' : 'quote'
    const series = await chain(
      'networks/solana/pools/' + address + '/ohlcv/' + query.pool + '&token=' + side,
      query.ttl,
    )
    return respond(tokenSeries(series.data.attributes.ohlcv_list, selected, true, Date.now()))
  } catch (cause) {
    return error('Chart unavailable.', 503, cause)
  }
}
