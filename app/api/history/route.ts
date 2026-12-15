import { validList, validRange } from '@/lib/history-api'
import { error, jsonBody, valid } from '@/lib/providers'
import { tracker } from '@/lib/tracker'

export async function POST(req: Request) {
  const data = await jsonBody(req)
  if (data instanceof Response) return data
  if (
    !validList(data?.mints, valid) ||
    typeof data.from !== 'number' ||
    typeof data.before !== 'number' ||
    !validRange(data.from, data.before)
  )
    return error('Invalid history request.', 400)
  try {
    const { mints, from, before } = data
    const chart = new URL(req.url).searchParams.get('chart') === '1'
    const response = await tracker('/history', { mints, from, before, chart })
    return Response.json(response ? await response.json() : { rows: [] }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (cause) {
    return error('Price history is temporarily unavailable.', 503, cause)
  }
}
