import assert from 'node:assert/strict'
import test from 'node:test'
import { cached, read, error, jsonBody } from '../lib/providers.ts'
import { createQuota, RateLimit, reserveScript } from '../lib/quota.ts'
import { pricesFor } from '../lib/market.ts'
import { SOL, USD } from '../lib/tokens.ts'

test('per-process windows limit attempts and allow recovery', async (t) => {
  let now = 0
  t.mock.method(Date, 'now', () => now)
  const q = createQuota()
  for (let i = 0; i < 10; i++) {
    for (let n = 0; n < 20; n++) await q.reserve('mentor', {})
    await assert.rejects(q.reserve('mentor', {}), RateLimit)
    now += 60000
  }
  await assert.rejects(q.reserve('mentor', {}), (e) => e.retryAfter === 85800)
  await q.reserve('rpc', {})
  now = 86400000
  await q.reserve('mentor', {})
})

test('shared limits work across instances and never send request data', async (t) => {
  const env = {
    UPSTASH_REDIS_REST_URL: 'https://fixture.upstash.io',
    UPSTASH_REDIS_REST_TOKEN: 'fixture',
  }
  const instances = [createQuota(), createQuota()]
  let calls = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, env.UPSTASH_REDIS_REST_URL)
    assert.equal(options.redirect, 'error')
    const [cmd, script, count, m, d, ...args] = JSON.parse(options.body)
    assert.deepEqual(
      [cmd, script, count, ...args],
      ['EVAL', reserveScript, 2, 20, 200, 120, 172800],
    )
    assert.match(m, /^rehearsol:\{mentor\}:m\d+$/)
    assert.match(d, /^rehearsol:\{mentor\}:d\d+$/)
    return Response.json({ result: ++calls > 20 ? 1 : 0 })
  })
  const results = await Promise.allSettled(
    Array.from({ length: 22 }, (_, i) => instances[i % 2].reserve('mentor', env)),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 20)
  assert.equal(calls, 22)
})
test('required, incomplete or unavailable quota configuration fails closed', async (t) => {
  const request = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ error: 'unavailable' }),
  )
  for (const env of [
    { REQUIRE_SHARED_QUOTA: 'true' },
    { UPSTASH_REDIS_REST_TOKEN: 'fixture' },
    { UPSTASH_REDIS_REST_TOKEN: 'fixture', UPSTASH_REDIS_REST_URL: 'https://example.org' },
  ]) {
    await assert.rejects(createQuota().reserve('rpc', env), RateLimit)
  }
  assert.equal(request.mock.callCount(), 0)
  await assert.rejects(
    createQuota().reserve('rpc', {
      UPSTASH_REDIS_REST_URL: 'https://fixture.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'fixture',
    }),
    RateLimit,
  )
  assert.equal(request.mock.callCount(), 1)
})
test('cache coalesces concurrent work and releases failures for retry', async () => {
  let calls = 0
  const load = () =>
    cached('fixture', 10, async () => {
      if (!calls++) throw Error()
      return 42
    })
  const pending = await Promise.allSettled([load(), load()])
  assert(pending.every((r) => r.status === 'rejected'))
  assert.deepEqual(await Promise.all([load(), load()]), [42, 42])
  assert.equal(calls, 2)
})
test('upstream throttling pauses calls and exposes a bounded retry time', async (t) => {
  let now = 100000
  t.mock.method(Date, 'now', () => now)
  let attempts = 0
  t.mock.method(globalThis, 'fetch', async () =>
    ++attempts === 1
      ? new Response(null, { status: 429, headers: { 'retry-after': '3' } })
      : Response.json({ ok: true }),
  )
  for (let i = 0; i < 2; i++) {
    const res = await read('rpc', 'https://fixture.invalid').catch((cause) =>
      error('failed', 503, cause),
    )
    assert.equal(res.status, 429)
    assert.equal(res.headers.get('retry-after'), '3')
  }
  assert.equal(attempts, 1)
  now += 3001
  assert.deepEqual(await read('rpc', 'https://fixture.invalid'), { ok: true })
})
test('slow provider requests abort', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    async (_, options) =>
      new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => reject(options.signal.reason), {
          once: true,
        })
      }),
  )
  const timer = setTimeout(() => {}, 1000)
  t.after(() => clearTimeout(timer))
  await assert.rejects(read('jupiter', 'https://fixture.invalid', {}, 15), { name: 'TimeoutError' })
})
test('market feed recovers missing prices without accepting stale core quotes', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.includes('simple/price'))
      return Response.json({ solana: { usd: 30, last_updated_at: 1 } })
    if (url.includes('api.jup.ag'))
      return Response.json({ [SOL]: { usdPrice: 120 }, [USD]: { usdPrice: 1 } })
    return new Response(null, { status: 503 })
  })
  const result = await pricesFor([])
  assert.equal(result[SOL].usd, 120)
  assert.equal(result[USD].source, 'Jupiter')
})
test('posted bodies are size limited without trusting Content-Length', async () => {
  const post = (body, extra = {}) =>
    jsonBody(
      new Request('https://fixture.invalid', {
        method: 'POST',
        body,
        headers: { 'content-type': 'application/json', ...extra },
      }),
      32,
    )
  assert.equal((await post('x'.repeat(33))).status, 413)
  assert.equal((await post('[]')).status, 400)
  assert.equal((await post('{}', { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.deepEqual(await post('{"amount":3}'), { amount: 3 })
})
