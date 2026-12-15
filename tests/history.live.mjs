// Read-only smoke check against a running local or deployed frontend.
// Only public core mints are sent. Never register mints or print credentials.
import assert from 'node:assert/strict'
import { SOL, USD } from '../lib/tokens.ts'
const origin = new URL(process.argv[2] ?? 'http://127.0.0.1:3210')
const before = Date.now()
const response = await fetch(new URL('/api/history', origin), {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  redirect: 'error',
  body: JSON.stringify({ mints: [SOL, USD], from: before - 3600000, before }),
  signal: AbortSignal.timeout(12000),
})
assert.equal(response.status, 200)
assert.match(response.headers.get('cache-control') ?? '', /no-store/)
const { rows } = await response.json()
assert(Array.isArray(rows))
const paired = rows.filter(
  ([time, values]) =>
    Number.isFinite(time) &&
    time <= before &&
    time >= before - 3600000 &&
    values.length === 2 &&
    values.every((v) => Number.isFinite(v) && v > 0),
)
assert(
  paired.length,
  'No paired SOL and USDC observations in the last hour. Check tracker settings and collection.',
)
const age = Math.round((before - Math.max(...paired.map(([time]) => time))) / 60000)
console.log('Paired history observations:', paired.length, 'Latest age in minutes:', age)
assert(age <= 15, 'No recent paired observation. Check the tracker schedule.')
