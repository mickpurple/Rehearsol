import { pricesFor } from '@/lib/market'
import { error, valid } from '@/lib/providers'
export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get('mints') || '').split(',').filter(Boolean)
  if (ids.length > 96 || !ids.every(valid)) return error('Invalid token list.', 400)
  const prices = await pricesFor(ids)
  return Object.keys(prices).length
    ? Response.json(prices)
    : error('Live prices are temporarily unavailable. Try again shortly.')
}
