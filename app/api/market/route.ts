import { after } from 'next/server'
import { validList } from '@/lib/history-api'
import { pricesFor } from '@/lib/market'
import { cached, error, jsonBody, valid } from '@/lib/providers'
import { tracker } from '@/lib/tracker'

export function GET(req: Request) {
  return market(req, [])
}

// Renew active practice mints alongside an ordinary live price request.
export async function POST(req: Request) {
  const body = await jsonBody(req)
  if (body instanceof Response) return body
  if (!validList(body?.track, valid)) return error('Invalid tracking list.', 400)
  return market(req, body.track)
}

async function market(req: Request, track: string[]) {
  const ids = (new URL(req.url).searchParams.get('mints') || '').split(',').filter(Boolean)
  if (ids.length > 96 || !ids.every(valid)) return error('Invalid token list.', 400)
  let prices
  try {
    prices = await pricesFor(ids)
  } catch (cause) {
    return error('Prices unavailable. Please retry shortly.', 503, cause)
  }
  if (!Object.keys(prices).length)
    return error('Live prices are temporarily unavailable. Try again shortly.')
  const mints = track.filter((mint) => prices[mint]).sort()
  if (mints.length && process.env.TRACKER_URL && process.env.TRACKER_SECRET) {
    after(async () => {
      try {
        await cached('register:' + mints.join(','), 3600, async () => {
          await tracker('/register', { mints })
        })
      } catch {
        console.warn('Price history registration failed.')
      }
    })
  }
  return Response.json(prices)
}
