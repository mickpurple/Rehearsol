import { jsonBody } from '@/lib/providers'
import { explain } from '@/lib/mentor-service'
import { parseContext } from '@/lib/mentor'

// Public clients cannot supply a model, prompts, token metadata or a trading journal.
export async function POST(request: Request) {
  const body = await jsonBody(request, 512)
  if (body instanceof Response) return body
  const context = parseContext(body)
  if (!context) return Response.json({ error: 'Unknown mentor topic.' }, { status: 400 })
  const reflection = await explain(context)
  return Response.json({ reflection }, { headers: { 'Cache-Control': 'no-store' } })
}
