import { validList, validRange } from '@/lib/history-api'
import { error, valid } from '@/lib/providers'
import { tracker } from '@/lib/tracker'

export async function POST(req: Request) {
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json')
    return error('Expected JSON.', 415)
  const data = await req.json().catch(() => null)
  if (!validList(data?.mints, valid) || !validRange(data.from, data.before))
    return error('Invalid history request.', 400)
  try {
    const { mints, from, before } = data
    const response = await tracker('/history', { mints, from, before })
    return Response.json(response ? await response.json() : { rows: [] }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch {
    return error('Price history is temporarily unavailable.')
  }
}
