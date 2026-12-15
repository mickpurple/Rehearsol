import assert from 'node:assert/strict'
import test from 'node:test'
import { POST } from '../app/api/wallet/history/route.ts'
import { walletHistory } from '../lib/helius.ts'
import { historyWindow, trackingMints } from '../lib/history.ts'
import { day } from '../lib/history-api.ts'
import { changeSession, newBook } from '../lib/portfolios.ts'
import { createQuota, RateLimit } from '../lib/quota.ts'
import { watchWallet } from '../lib/session.ts'
import { gap } from '../lib/timeline.ts'
import { SOL, USD } from '../lib/tokens.ts'
import {
  claimGaps,
  walletReviewTicks,
  verifyChanges,
  walletEstimates,
  walletSlots,
} from '../lib/wallet-history.ts'

const address = '11111111111111111111111111111111'
const xo = 'xoUSDq85Rjsb6SbUwJyreFgeWQvxdkT7R3c3g7s6p5Y'
const to = Math.floor(Date.now() / 1000) * 1000 - 60000
const from = to - 3600000
const at = (minutes) => from + minutes * 60000
const wallet = {
  address,
  time: from,
  tokens: [],
  holdings: { [SOL]: 1 },
  metadataFailed: false,
  omitted: 0,
}
const opening = wallet.holdings
const pair = { from, to, opening, closing: opening }
const p = {
  since: from,
  mirror: address,
  ticks: [
    { time: from, wallet: 100, practice: 100 },
    { time: to, wallet: 105, practice: 105 },
  ],
  holdings: opening,
  trades: [],
  tokens: [],
}
const book = newBook({ ...p, wallet })
const refresh = (next) =>
  changeSession(book, (s) => watchWallet(s, { ...wallet, time: to, ...next }))
const mark = (minutes, prices = { [SOL]: 100, [USD]: 1 }) => ({ time: at(minutes), prices })
const tx = (id, minute, balanceChanges = [], extra = {}) => ({
  signature: String(id).repeat(86),
  timestamp: at(minute) / 1000,
  balanceChanges,
  fee: 0.000005,
  feePayer: address,
  error: null,
  ...extra,
})
const page = (data, hasMore = false) => ({
  data,
  pagination: { hasMore, nextCursor: hasMore ? data.at(-1)?.signature : null },
})
const read = (data) => walletHistory(address, from, to, async () => page(data))

test('only complete, same-address wallet reads across a meaningful gap create shared anchors', () => {
  assert.deepEqual(refresh().walletGaps, [pair])
  for (const change of [
    { time: from + gap },
    { time: from - 1 },
    { omitted: 1 },
    { metadataFailed: true },
    { metadataFailed: undefined },
    { unverified: [SOL] },
    { holdings: { [xo]: 1 } },
    { address: USD },
  ])
    assert.equal(refresh(change).walletGaps, undefined)
  const unlinked = newBook({ ...p, wallet, mirror: undefined })
  assert.equal(
    changeSession(unlinked, (s) => watchWallet(s, { ...wallet, time: to })).walletGaps,
    undefined,
  )
  const query = historyWindow({ ...refresh(), wallet: { ...wallet, holdings: { [xo]: 3 } } })
  assert.ok(!query.mints.includes(xo))
  assert.deepEqual(trackingMints(refresh()), [SOL])
  assert.deepEqual(walletSlots(p, [mark(0), mark(4), mark(60)]), [mark(4)])
  assert.deepEqual(walletSlots({ ...p, ticks: [...p.ticks, { time: from }] }, [mark(4)]), [])
})

test('complete empty history verifies an unchanged wallet, with estimates only at priced slots', async () => {
  const changes = verifyChanges(pair, await read([]))
  assert.deepEqual(changes, [])
  const totals = walletEstimates(
    p,
    [{ ...pair, changes }],
    [mark(0), mark(4), mark(8, {}), mark(12, { [SOL]: 127 }), mark(60)],
  )
  assert.deepEqual(
    [...totals],
    [
      [at(4), 100],
      [at(12), 127],
    ],
  )
  assert.equal(verifyChanges({ ...pair, closing: { [SOL]: 1.000000001 } }, []), undefined)
  assert.equal(walletEstimates(p, [pair], [mark(4)]).size, 0)
})

test('paginated transfers, wrap, swap, failed fee and SPL-only activity reconcile in UI units', async () => {
  const receive = tx(1, 5, [{ mint: xo, amount: 3, decimals: 6 }], { feePayer: USD })
  const wrap = tx(2, 10, [
    { mint: 'SOL', amount: -0.500005, decimals: 9 },
    { mint: SOL, amount: 0.5, decimals: 9 },
  ])
  const swap = tx(3, 20, [
    { mint: 'SOL', amount: -0.100005, decimals: 9 },
    { mint: USD, amount: 14, decimals: 6 },
  ])
  const failed = tx(4, 30, [], { error: 'failed' })
  const send = tx(5, 40, [{ mint: xo, amount: -3, decimals: 6 }])
  const cursors = []
  const changes = await walletHistory(address, from, to, async (before) => {
    cursors.push(before)
    return before ? page([wrap, receive, tx(8, -5)], true) : page([send, failed, swap], true)
  })
  assert.deepEqual(cursors, [undefined, swap.signature])
  const closing = { [SOL]: 0.89998, [USD]: 14 }
  const verified = verifyChanges({ ...pair, closing }, changes)
  assert.equal(verified.length, 5)
  const marks = [
    mark(1),
    mark(7),
    mark(10),
    mark(11, { [SOL]: 100, [xo]: 0.9 }),
    mark(22),
    mark(31),
    mark(41),
  ]
  const totals = walletEstimates(p, [{ ...pair, closing, changes: verified }], marks)
  assert.deepEqual(
    [...totals.values()].map((v) => +v.toFixed(5)),
    [100, 103, 102.6995, 106.999, 106.9985, 103.998],
  )
  assert.equal(totals.has(at(10)), false)
  assert.equal(marks[1].prices[xo], undefined)
  assert.deepEqual(opening, { [SOL]: 1 })
})

test('separate payer fees require reconciliation and closed positions can reach zero', async () => {
  const reported = await read([tx(1, 5, [{ mint: 'SOL', amount: -0.25, decimals: 9 }])])
  for (const left of [0.75, 0.749995]) {
    const verified = verifyChanges({ ...pair, closing: { [SOL]: left } }, reported)
    assert.equal(Math.round(verified[0].delta[SOL] * 1e9), Math.round((left - 1) * 1e9))
  }
  assert.equal(verifyChanges(pair, reported), undefined)
  const changes = [
    { time: at(10), delta: { [SOL]: -1 } },
    { time: at(20), delta: { [SOL]: 1 } },
  ]
  assert.equal(walletEstimates(p, [{ ...pair, changes }], [mark(14)]).get(at(14)), 0)
  assert.equal(
    verifyChanges(pair, [
      { time: at(10), delta: { [SOL]: -2 } },
      { time: at(20), delta: { [SOL]: 2 } },
    ]),
    undefined,
  )
  for (const time of [from - 1000, from, to - 1000, to + 1000])
    assert.equal(verifyChanges(pair, [{ time, delta: {} }]), undefined)
})

test('malformed timestamps, duplicate signatures, unknown amounts and truncated pages fail closed', async () => {
  const valid = tx(1, 12)
  for (const data of [
    [valid, valid],
    [valid, tx(2, 18)],
    [{ ...valid, timestamp: null }],
    [{ ...valid, balanceChanges: null }],
    [tx(1, 12, [{ mint: USD, amount: '4', decimals: 6 }])],
    [tx(1, 12, [{ mint: SOL, amount: 1, decimals: 8 }])],
    [tx(1, 12, [{ mint: USD, amount: 3, decimals: 6 }], { error: 'failed' })],
  ])
    await assert.rejects(read(data))
  for (const pagination of [undefined, {}, { hasMore: true }, { hasMore: 'false' }])
    await assert.rejects(
      walletHistory(address, from, to, async () => ({ data: [valid], pagination })),
    )
  let calls = 0
  await assert.rejects(
    walletHistory(address, from, to, async () => page([tx(++calls, 50 - calls)], true)),
  )
  assert.equal(calls, 3)
})

test('one claim covers multiple gaps, rejects stale results and caches only independent verified changes', () => {
  const pending = {
    ...refresh(),
    walletGaps: [pair, { ...pair, from: to + 60000, to: to + 3600000, closing: { [SOL]: 2 } }],
  }
  const ends = pending.walletGaps.map((g) => g.to)
  const now = ends[1]
  const a = claimGaps(pending, address, ends, now)
  assert.deepEqual(a.query, { address, from, to: now })
  assert.equal(claimGaps(a.book, address, ends, now + 1), undefined)
  const b = claimGaps(a.book, address, ends, now + gap)
  assert.equal(a.finish(b.book, []), b.book)
  for (const replacement of [undefined, { ...wallet, address: USD }]) {
    const switched = changeSession(a.book, (s) => watchWallet(s, replacement))
    assert.equal(switched.walletGaps, undefined)
    assert.equal(a.finish(switched, []), switched)
  }
  const saved = a.finish(a.book, [])
  assert.deepEqual(saved.walletGaps[0].changes, [])
  assert.equal(saved.walletGaps[1].changes, undefined)
  assert.equal(saved.portfolios, pending.portfolios)
  assert.equal(saved.wallet, pending.wallet)
  assert.equal(claimGaps(saved, address, [to], now + day), undefined)
})

test('read-only route validates limits, keeps credentials server-side and honors provider cooldown', async (t) => {
  let clock = to
  t.mock.method(Date, 'now', () => clock)
  const synthetic = 'fixture-only'
  delete process.env.HELIUS_API_KEY
  for (const key of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'REQUIRE_SHARED_QUOTA'])
    delete process.env[key]
  let calls = 0
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++
    requests.push({
      url: new URL(url),
      key: options.headers['X-Api-Key'],
      redirect: options.redirect,
    })
    if (calls === 1) return Response.json(page([tx(1, 20)], true))
    if (calls === 2) return Response.json(page([tx(2, 12)]))
    return new Response(null, { status: 429, headers: { 'retry-after': '20' } })
  })
  const post = (extra = {}, site = 'same-origin') =>
    POST(
      new Request('http://localhost/api/wallet/history', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': site },
        body: JSON.stringify({ address, from, to, ...extra }),
      }),
    )
  assert.equal((await post()).status, 503)
  process.env.HELIUS_API_KEY = synthetic
  for (const extra of [
    { address: 'bad' },
    { from: to - gap },
    { to: to + day },
    { from: to - 31 * day },
    { before: 'cursor' },
    { from: 1.1 },
  ])
    assert.equal((await post(extra)).status, 400)
  assert.equal((await post({}, 'cross-site')).status, 403)
  assert.equal((await post({ address: 'x'.repeat(350) })).status, 413)
  assert.equal(calls, 0)
  const response = await post()
  assert.equal(response.status, 200)
  assert.match(response.headers.get('cache-control'), /no-store/)
  const body = await response.text()
  assert.doesNotMatch(body, /signature|feePayer|fixture-only/)
  assert.equal(JSON.parse(body).changes.length, 2)
  assert.equal(requests[1].url.searchParams.get('before'), tx(1, 20).signature)
  for (const { url, key, redirect } of requests) {
    assert.equal(url.origin, 'https://api.helius.xyz')
    assert.equal(url.searchParams.get('tokenAccounts'), 'balanceChanged')
    assert.equal(url.searchParams.get('limit'), '100')
    assert.ok(!url.href.includes(synthetic))
    assert.equal(key, synthetic)
    assert.equal(redirect, 'error')
  }
  clock += 1000
  for (let i = 0; i < 2; i++) {
    const limited = await post()
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('retry-after'), '20')
  }
  assert.equal(calls, 3)
})

test('per-second, minute and day budgets count pages and can be shared across instances', async (t) => {
  let clock = 0
  t.mock.method(Date, 'now', () => clock)
  const q = createQuota()
  for (let i = 0; i < 250; i++) {
    clock = Math.floor(i / 12) * 60000 + Math.floor((i % 12) / 2) * 1000
    await q.reserve('helius', {})
    if (i === 1) await assert.rejects(q.reserve('helius', {}), (e) => e.retryAfter === 1)
    if (i === 11) await assert.rejects(q.reserve('helius', {}), (e) => e.retryAfter === 55)
  }
  clock += 1000
  await assert.rejects(q.reserve('helius', {}), RateLimit)
  let command
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    command = JSON.parse(options.body)
    return Response.json({ result: 3 })
  })
  await assert.rejects(
    createQuota().reserve('helius', {
      UPSTASH_REDIS_REST_URL: 'https://fixture.upstash.io',
      UPSTASH_REDIS_REST_TOKEN: 'synthetic',
    }),
    (e) => e.retryAfter === 1,
  )
  assert.equal(command[2], 3)
  assert.match(command[5], /^rehearsol:\{helius\}:s\d+$/)
  assert.deepEqual(command.slice(6), [12, 250, 2, 120, 172800, 2])
})

test('legacy recovery reverses wallet activity and validates the original mirror, independent of practice fills', () => {
  const ledger = {
    origin: 'copy',
    since: from,
    positions: { [SOL]: { openingUnits: 1 }, [USD]: { openingUnits: 0 } },
  }
  const ticks = [
    { time: at(2), held: 105, practice: 120 },
    { time: at(5), held: 106, practice: 121, wallet: 111 },
    { time: at(20), held: 120, practice: 140 },
  ]
  const legacy = newBook({
    ...p,
    ledger,
    ticks,
    holdings: { [SOL]: 0.1, [USD]: 90 },
    wallet: { ...wallet, time: to, holdings: { [USD]: 125 } },
  })
  const claim = claimGaps(legacy, address, [], to, at(4))
  assert.deepEqual(claim.query, { address, from, to })
  assert.equal(claimGaps(claim.book, address, [], to, at(4)), undefined)
  assert.equal(claim.finish(claim.book, []), claim.book)
  const result = claim.finish(claim.book, [{ time: at(10), delta: { [SOL]: -1, [USD]: 125 } }])
  const estimates = walletEstimates(result.portfolios[0], result.walletGaps, [mark(4), mark(15)])
  assert.equal(estimates.get(at(2)), 105)
  assert.equal(estimates.get(at(4)), 100)
  assert.equal(estimates.get(at(15)), 125)
  assert.ok(!estimates.has(at(5)) && !estimates.has(at(20)))
  assert.equal(result.portfolios, legacy.portfolios)
  assert.equal(claimGaps(result, address, [], to, at(4)), undefined)
  assert.equal(claimGaps(legacy, address, [], to + 180000, at(4)), undefined)
  assert.equal(
    claimGaps({ ...legacy, wallet: { ...legacy.wallet, omitted: 1 } }, address, [], to, at(4)),
    undefined,
  )
  assert.equal(claimGaps({ ...legacy, portfolios: [p] }, address, [], to, at(4)), undefined)
})

test('only redundant, near-simultaneous refresh ticks collapse in the wallet chart', () => {
  const pending = { time: from, practice: 100, held: 90 }
  const ready = { ...pending, time: from + 1000, wallet: 86 }
  assert.deepEqual(walletReviewTicks([pending, ready]), [ready])
  for (const tick of [
    { ...pending, practice: 101 },
    { ...pending, held: 91 },
    { ...pending, wallet: 0 },
    { ...pending, estimatedXO: false },
    { ...pending, time: from - 20000 },
  ]) {
    assert.deepEqual(walletReviewTicks([tick, ready]), [tick, ready])
  }
})
