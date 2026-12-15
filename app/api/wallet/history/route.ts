import { setTimeout as wait } from 'node:timers/promises'
import { error, jsonBody, read, valid } from '../../../../lib/providers.ts'
import { walletHistory } from '../../../../lib/helius.ts'
import { day } from '../../../../lib/history-api.ts'
import { gap } from '../../../../lib/timeline.ts'

// Keep addresses out of request URLs and do not accept client-supplied cursors or filters.
export async function POST(req: Request) {
  const body = await jsonBody(req, 256)
  if (body instanceof Response) return body
  const { address, from, to } = body
  const now = Date.now()
  if (
    Object.keys(body).length !== 3 ||
    typeof address !== 'string' ||
    !valid(address) ||
    typeof from !== 'number' ||
    !Number.isSafeInteger(from) ||
    from < now - 30 * day ||
    typeof to !== 'number' ||
    !Number.isSafeInteger(to) ||
    to > now ||
    to - from <= gap
  )
    return error('Invalid wallet history request.', 400)

  const key = process.env.HELIUS_API_KEY
  if (!key) return error('Wallet history unavailable.')
  try {
    const changes = await walletHistory(address, from, to, async (before) => {
      // Pace sequential pages within the Free plan's two requests per second.
      if (before) await wait(510)
      const url = new URL('https://api.helius.xyz/v1/wallet/' + address + '/history')
      url.searchParams.set('limit', '100')
      url.searchParams.set('tokenAccounts', 'balanceChanged')
      if (before) url.searchParams.set('before', before)
      return read('helius', url.href, { headers: { 'X-Api-Key': key } }, 4500)
    })
    return Response.json({ changes }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (cause) {
    return error('Wallet history unavailable.', 503, cause)
  }
}
