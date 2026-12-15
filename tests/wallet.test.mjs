import test from 'node:test'
import assert from 'node:assert/strict'
import { observe, portfolioValues } from '../lib/dashboard.ts'
import { fresh, mirrorWallet, watchWallet } from '../lib/session.ts'
import { SOL } from '../lib/tokens.ts'
import { selectWalletHoldings, walletBalances } from '../lib/wallet.ts'

const token = { mint: 'copied', name: 'Copied', symbol: 'C', decimals: 6 }
const prices = { [SOL]: { usd: 100 }, copied: { usd: 5 } }
const wallet = {
  address: 'example',
  time: 100,
  holdings: { [SOL]: 1, copied: 2 },
  tokens: [token],
  omitted: 0,
  metadataFailed: false,
}
const mirrored = mirrorWallet(watchWallet(fresh(), wallet), wallet, 110, prices)

test('wallet reads combine wrapped and native SOL and reject incomplete RPC results', () => {
  const info = { mint: SOL, tokenAmount: { uiAmountString: '0.5' } }
  const account = { account: { data: { parsed: { info } } } }
  assert.deepEqual(walletBalances(1e9, [[account], []]), { [SOL]: 1.5 })
  assert.throws(() => walletBalances(null, [[], []]))
  assert.throws(() => walletBalances(0, [[account], null]))
  assert.throws(() => walletBalances(0, [[{ account: { data: {} } }], []]))
  info.tokenAmount.uiAmountString = 'invalid'
  assert.throws(() => walletBalances(0, [[account], []]))
})

test('a copied mint in position 13 keeps its quantity and metadata slot', () => {
  const extras = Object.fromEntries(Array.from({ length: 12 }, (_, i) => ['mint' + i, 1]))
  const all = { ...extras, ...wallet.holdings }
  const result = selectWalletHoldings(all, ['sold', 'copied', 'copied'])
  assert.equal(result.extra.length, 12)
  assert.equal(result.extra[0], 'copied')
  assert.equal(result.holdings.copied, 2)
  assert.equal(result.holdings[SOL], 1)
  assert.equal(result.omitted, 1)
  assert.ok(!result.extra.includes('sold'))
  assert.ok(!result.extra.includes(SOL))
})

test('missing metadata pauses Compare even with a live price, then recovers', () => {
  const first = observe(mirrored, prices, 100)
  const partial = watchWallet(first, { ...wallet, tokens: [] })
  const view = portfolioValues(partial, prices)
  assert.equal(partial.wallet.holdings.copied, 2)
  assert.equal(view.wallet.omitted, 1)
  assert.equal(view.incomplete, true)
  assert.equal(view.walletReady, false)
  assert.equal(view.comparisonReady, false)
  const gap = observe(partial, prices, 70_000).ticks.at(-1)
  assert.equal(gap.wallet, undefined)
  assert.equal(gap.held, 110)
  const recovered = watchWallet(partial, wallet)
  assert.equal(portfolioValues(recovered, prices).comparisonReady, true)
  assert.deepEqual(observe(recovered, prices, 80_000).ticks.at(-1), {
    time: 80_000,
    practice: 110,
    held: 110,
    wallet: 110,
  })
})

test('a confirmed removal is a real difference and leaves practice unchanged', () => {
  const sold = watchWallet(mirrored, { ...wallet, holdings: { [SOL]: 1 }, tokens: [] })
  assert.equal(portfolioValues(sold, prices).comparisonReady, true)
  assert.deepEqual(observe(sold, prices, 100).ticks, [
    { time: 100, practice: 110, held: 110, wallet: 100 },
  ])
})

test('unrelated unsupported tokens stay excluded without blocking the copy', () => {
  const extra = { ...wallet, holdings: { ...wallet.holdings, unsupported: 4 }, omitted: 1 }
  const view = portfolioValues(watchWallet(mirrored, extra), prices)
  assert.equal(view.wallet.omitted, 2)
  assert.equal(view.walletReady, true)
  assert.equal(view.actual.total, 110)
})

test('failed metadata requests prevent copying a partial wallet before the first mirror', () => {
  const session = watchWallet(fresh(), { ...wallet, tokens: [], metadataFailed: true })
  assert.equal(portfolioValues(session, prices).walletReady, false)
})

test('stale or pending wallet reads block copies and paired history only', () => {
  for (const status of ['failed', 'refreshing']) {
    const view = portfolioValues(mirrored, prices, status)
    assert.equal(view.walletReady, false)
    assert.equal(view.comparisonReady, false)
    assert.deepEqual(observe(mirrored, prices, 100, status).ticks, [
      { time: 100, practice: 110, held: 110, wallet: undefined },
    ])
    const unlinked = { ...mirrored, mirror: undefined, copied: undefined }
    assert.equal(observe(unlinked, prices, 100, status).ticks.length, 1)
  }
})

test('starting a refresh alone does not interrupt a paired wallet line', () => {
  const first = observe(mirrored, prices, 100)
  assert.equal(observe(first, prices, 120100, 'refreshing'), first)
  assert.equal(observe(first, prices, 120100, 'failed').ticks.at(-1).wallet, undefined)
  const changed = observe(first, { ...prices, [SOL]: { usd: 110 } }, 120100, 'refreshing')
  assert.equal(changed.ticks.at(-1).practice, 120)
  assert.equal(changed.ticks.at(-1).wallet, undefined)
})
