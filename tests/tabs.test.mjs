import assert from 'node:assert/strict'
import test from 'node:test'
import {
  activate,
  checkEdit,
  createPractice,
  deletePractice,
  fillPractice,
  newBook,
  observeBook,
  renamePractice,
  resetPractice,
  restoreBook,
  selectedPractice,
} from '../lib/portfolios.ts'
import { fresh, sameWallet } from '../lib/session.ts'
import { known, SOL, USD } from '../lib/tokens.ts'

const now = 1_800_000_000_000
const prices = { [SOL]: { usd: 100, time: now }, [USD]: { usd: 1, time: now } }
const start = () => observeBook(newBook(), prices, now)
const read = (book) => restoreBook(JSON.stringify(book))
const buy = (book, target, amount, note) =>
  fillPractice(
    book,
    target,
    known[SOL],
    { input: USD, output: SOL, amount, received: amount / 100, time: now },
    prices,
    now,
    { note },
  )

test('two confirmations reviewed at the same balance apply to the latest ledger', () => {
  const book = start()
  const a = selectedPractice(read(book))
  const b = selectedPractice(read(book))
  const first = buy(book, a, 100, 'first')
  const observed = observeBook(read(first), prices, now + 1)
  const second = selectedPractice(buy(read(observed), b, 200, 'second'))
  assert.equal(second.holdings[USD], 700)
  assert.equal(second.holdings[SOL], 3)
  assert.equal(second.ledger.positions[SOL].cost, 300)
  assert.deepEqual(
    second.trades.map((trade) => trade.intent.note),
    ['second', 'first'],
  )
  assert.equal(second.fillCount, 2)
})

test('competing purchases and sales cannot spend the same balance twice', () => {
  const book = start()
  const target = selectedPractice(book)
  const first = buy(book, target, 800)
  assert.throws(() => buy(read(first), target, 300), /Insufficient/)
  assert.equal(selectedPractice(first).holdings[USD], 200)
  const sell = (current) =>
    fillPractice(
      current,
      selectedPractice(first),
      known[SOL],
      { input: SOL, output: USD, amount: 6, received: 600, time: now },
      prices,
      now,
    )
  const sold = sell(first)
  assert.throws(() => sell(read(sold)), /Insufficient/)
  assert.equal(selectedPractice(sold).holdings[SOL], 2)
  assert.equal(selectedPractice(sold).trades.length, 2)
})

test('selection in another tab cannot redirect a trade, even after reset or deletion', () => {
  const book = start()
  const original = selectedPractice(book)
  const next = observeBook(createPractice(book, 'Other', fresh(50)), prices, now)
  const other = selectedPractice(next)
  const filled = buy(read(next), original, 75)
  assert.equal(selectedPractice(filled).holdings[USD], 925)
  assert.equal(selectedPractice(activate(filled, other.id)).holdings[USD], 50)
  assert.throws(() => buy(resetPractice(next, original.id, 500), original, 75), /Portfolio changed/)
  assert.throws(() => buy(deletePractice(next, original.id), original, 25), /Portfolio changed/)
})

test('stale destructive forms detect trades even after the 150-fill journal wraps', () => {
  let book = start()
  for (let i = 0; i < 150; i++) book = buy(book, selectedPractice(book), 1)
  const original = selectedPractice(read(book))
  const later = buy(book, original, 2)
  assert.equal(selectedPractice(later).trades.length, original.trades.length)
  assert.throws(() => checkEdit(later, original), /changed in another tab/)
  assert.doesNotThrow(() => checkEdit(later, original, false))
  assert.doesNotThrow(() => checkEdit(observeBook(book, prices, now + 65_000), original))
  const renamed = renamePractice(book, original.id, 'New name')
  assert.throws(() => checkEdit(renamed, original, false), /changed in another tab/)
})

test('a wallet reload matches the same saved snapshot only', () => {
  const original = { address: 'watched', time: now }
  assert.ok(sameWallet({ ...original }, original))
  assert.equal(sameWallet({ ...original, time: now + 1 }, original), false)
  assert.equal(sameWallet({ ...original, address: 'other' }, original), false)
  assert.equal(sameWallet(undefined, original), false)
})
