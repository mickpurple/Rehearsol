import assert from 'node:assert/strict'
import test from 'node:test'
import { remember, riskNotes, sortTokens, toggleWatch } from '../lib/discovery.ts'
import { fresh, mirrorWallet } from '../lib/session.ts'
import { known, SOL } from '../lib/tokens.ts'

const a = { mint: 'a', symbol: 'X' }
const b = { mint: 'b', symbol: 'X' }
const sol = known[SOL]
test('saving and removing use mint identity and survive budget changes and copying', () => {
  const saved = toggleWatch(toggleWatch(fresh(), a), b)
  const wallet = { holdings: { [SOL]: 1 }, tokens: [], address: 'example' }
  const copy = mirrorWallet(fresh(50, saved), wallet, 100, { [SOL]: { usd: 100 } })
  assert.deepEqual(copy.watchlist, [b, a])
  assert.deepEqual(toggleWatch(copy, { ...b }).watchlist, [a])
  assert.deepEqual(saved.watchlist, [b, a])
})
test('recent tokens are distinct, newest first, and bounded', () => {
  let session = fresh()
  for (let i = 0; i < 7; i++) session = remember(session, { mint: String(i) })
  assert.deepEqual(
    remember(session, { mint: '4' }).recent.map((t) => t.mint),
    ['4', '6', '5', '3', '2'],
  )
})
test('sorts keep missing metrics last and handle real zeros', () => {
  const prices = {
    a: { change: -20, volume: 50, liquidity: 0 },
    b: { change: 0, volume: 0, liquidity: 5000 },
  }
  const list = [sol, a, b]
  assert.deepEqual(sortTokens(list, prices, 'gains'), [b, a, sol])
  assert.deepEqual(sortTokens(list, prices, 'losses'), [a, b, sol])
  assert.deepEqual(sortTokens(list, prices, 'volume'), [a, b, sol])
  assert.deepEqual(sortTokens(list, prices, 'liquidity'), [b, a, sol])
  assert.deepEqual(list, [sol, a, b])
})
test('risk notes distinguish unknown fields from measured low values', () => {
  assert.match(riskNotes(a, undefined).join(' '), /No market price.*mint/)
  assert.match(riskNotes(sol, { change: null })[0], /Missing market data/)
  const low = riskNotes(a, { liquidity: 0, volume: 0, change: -20 })
  assert.equal(low.length, 4)
  assert.match(low[0], /Liquidity/)
  assert.deepEqual(riskNotes(sol, { liquidity: 100000, volume: 10000, change: 0 }), [])
})
