// Operator CLI only. Never expose the shared registry through the frontend.
import { known } from '../lib/tokens.ts'

const url = new URL(process.env.TRACKER_URL)
const secret = process.env.TRACKER_SECRET
if (!secret || (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)))
  throw Error('Check server-side tracker settings')

async function call(path) {
  const res = await fetch(new URL(path, url), {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(75000),
    headers: { Authorization: 'Bearer ' + secret },
  })
  if (!res.ok) throw Error('Tracker returned HTTP ' + res.status)
  return res.json()
}
const label = (mint) => known[mint]?.symbol ?? mint.slice(0, 5) + '…' + mint.slice(-5)
if (process.argv.includes('--probe')) {
  const statuses = await call('/probe')
  for (const [mint, status] of Object.entries(statuses)) console.log(label(mint), status)
}
if (process.argv.includes('--recover')) {
  const results = await call('/recover')
  console.table(
    results.map(({ mint, added, unavailable }) => ({
      token: label(mint),
      added,
      unavailable: !!unavailable,
    })),
  )
}
const { tokens, slots, skipped, before } = await call('/coverage')
console.log(
  'Last 24 hours ending',
  new Date(before).toISOString(),
  'slots',
  slots,
  'skipped since first slot',
  skipped,
)
console.table(
  tokens.map(({ mint, observed, repaired, missing, latest }) => ({
    token: label(mint),
    observed,
    repaired,
    missing,
    last: latest ? new Date(latest).toISOString() : 'No chart price',
  })),
)
