import { quota } from './quota.ts'
// Server only. Never forward browser headers, arbitrary URLs or provider keys.
export async function tracker(
  path: '/register' | '/history',
  body: object,
  env: Record<string, string | undefined> = process.env,
) {
  const origin = env.TRACKER_URL
  const secret = env.TRACKER_SECRET
  if (!origin || !secret) return
  const url = new URL(path, origin)
  if (
    url.protocol !== 'https:' &&
    !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname))
  )
    throw Error('Invalid tracker URL.')
  await quota.reserve('tracker', env)
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  if (!res.ok) throw Error('Price tracking unavailable.')
  return res
}
