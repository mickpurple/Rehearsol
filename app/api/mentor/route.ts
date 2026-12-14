import { explain } from '@/lib/mentor-service'
import { parseContext } from '@/lib/mentor'

// Public clients cannot supply a model, prompts, token metadata or a trading journal.
export async function POST(request: Request) {
  if (request.headers.get('sec-fetch-site') === 'cross-site')
    return new Response(null, { status: 403 })
  const type = request.headers.get('content-type')?.split(';')[0]
  if (type !== 'application/json') return new Response(null, { status: 415 })
  if (Number(request.headers.get('content-length')) > 512)
    return new Response(null, { status: 413 })
  const context = parseContext(await request.json().catch(() => null))
  if (!context) return Response.json({ error: 'Unknown mentor topic.' }, { status: 400 })
  const reflection = await explain(context)
  return Response.json({ reflection }, { headers: { 'Cache-Control': 'no-store' } })
}
