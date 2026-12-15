import test from 'node:test'
import assert from 'node:assert/strict'
import { known, USD, SOL } from '../lib/tokens.ts'
import { fresh, mirrorWallet, settle, watchWallet } from '../lib/session.ts'
import {
  activate,
  changeSession,
  copiedMints,
  createPractice,
  deletePractice,
  nameIssue,
  newBook,
  observeBook,
  renamePractice,
  resetPractice,
  restoreBook,
  selectedPractice,
  sessionFor,
  suggestedName,
} from '../lib/portfolios.ts'
import { marketMints, portfolioValues } from '../lib/dashboard.ts'
import { remember, toggleWatch } from '../lib/discovery.ts'
import { comparePractices } from '../lib/compare-practices.ts'
import { comparisonInsight } from '../lib/insights.ts'
import { parseContext } from '../lib/mentor.ts'

const now = 1_800_000_000_000
const rate = (sol = 100, time = now) => ({ [USD]: { usd: 1, time }, [SOL]: { usd: sol, time } })
const wallet = { address: 'example', holdings: { [SOL]: 3 }, tokens: [], omitted: 0, time: now }
const initial = () => observeBook(newBook(), rate(), now)
const two = () => observeBook(createPractice(initial(), 'Experiment', fresh(500)), rate(), now + 5)
const trade = (book, received = 1) =>
  changeSession(book, (s) =>
    settle(
      s,
      known[SOL],
      { input: USD, output: SOL, amount: 100, received, time: now + 10 },
      rate(),
      now + 10,
      { reason: 'experiment', note: 'private' },
    ),
  )

test('a legacy practice migrates once, preserving its ledger, activity and shared data', () => {
  const saved = sessionFor(trade(initial()))
  const original = { ...saved, wallet, recent: [known[SOL]], watchlist: [known[SOL]] }
  const book = restoreBook(JSON.stringify({ ...original, plans: [{ retired: true }] }))
  assert.equal(book.portfolios.length, 1)
  const { id, name } = selectedPractice(book)
  const data = sessionFor(book)
  assert.equal(name, 'Main portfolio')
  assert.equal(id, book.activeId)
  assert.deepEqual(data, JSON.parse(JSON.stringify(original)))
  assert.deepEqual(restoreBook(JSON.stringify(book)), book)
  assert.throws(() => restoreBook('{"version":2,"portfolios":[]}'))
  assert.throws(() => restoreBook('{"version":3}'))
  assert.throws(() => restoreBook('{}'))
})

test('practice budgets, trades, notes, positions and resets stay independent across reload', () => {
  let book = trade(two())
  const id = book.activeId
  assert.equal(sessionFor(book).holdings[USD], 400)
  assert.equal(sessionFor(book).trades[0].intent.note, 'private')
  book = changeSession(book, (s) => remember(toggleWatch(s, known[SOL]), known[SOL]))
  book = activate(book, 'main')
  const main = sessionFor(book)
  assert.equal(main.holdings[USD], 1000)
  assert.deepEqual(main.trades, [])
  assert.equal(main.ledger.positions[SOL], undefined)
  assert.equal(main.watchlist[0].mint, SOL)
  assert.equal(main.recent[0].mint, SOL)
  book = restoreBook(JSON.stringify(activate(book, id)))
  assert.equal(book.activeId, id)
  assert.equal(sessionFor(book).trades.length, 1)
  book = resetPractice(book, 'main', 50)
  assert.equal(book.portfolios[0].pendingUSD, 50)
  assert.equal(selectedPractice(book).holdings[SOL], 1)
  assert.equal(resetPractice(book, id, 400).watchlist.length, 1)
  assert.throws(() => resetPractice(book, id, Infinity))
})

test('names must be distinct and deleting the final portfolio is blocked', () => {
  const book = two()
  assert.ok(nameIssue(book, '  '))
  assert.ok(nameIssue(book, 'x'.repeat(33)))
  assert.equal(suggestedName(book, 'Experiment'), 'Experiment 2')
  assert.throws(() => createPractice(book, ' MAIN PORTFOLIO ', fresh()))
  assert.throws(() => renamePractice(book, 'main', 'Experiment'))
  const renamed = renamePractice(book, book.activeId, ' New idea ')
  assert.equal(selectedPractice(renamed).name, 'New idea')
  assert.equal(deletePractice(renamed, 'main').activeId, book.activeId)
  const last = deletePractice(renamed, book.activeId)
  assert.equal(last.activeId, 'main')
  assert.equal(deletePractice(last, 'main'), last)
  assert.equal(activate(last, 'not-a-portfolio'), last)
})

test('wallet copies never replace the source, even with multiple independent copies', () => {
  const main = changeSession(trade(initial()), (s) => watchWallet(s, wallet))
  const copy = mirrorWallet(sessionFor(main), wallet, 300, rate())
  let book = createPractice(main, 'First copy', copy)
  book = createPractice(book, 'Second copy', mirrorWallet(sessionFor(book), wallet, 300, rate()))
  assert.equal(book.portfolios[0].trades.length, 1)
  assert.equal(book.portfolios[1].trades.length, 0)
  assert.equal(book.portfolios[2].mirror, wallet.address)
  assert.notEqual(book.portfolios[2].holdings, wallet.holdings)
  book = activate(book, 'main')
  const marked = observeBook(book, rate(), now + 20)
  assert.equal(marked.portfolios[1].ticks.at(-1).wallet, 300)
  assert.equal(marked.portfolios[0].ticks.at(-1).wallet, undefined)
  const detached = changeSession(marked, (s) => watchWallet(s))
  assert.ok(detached.portfolios.every((p) => !p.mirror && !p.copied))
  assert.equal(detached.portfolios[1].holdings[SOL], 3)
  assert.equal(portfolioValues(sessionFor(detached, detached.portfolios[2]), rate()).linked, false)
})

test('all copies share token priority for this address only, ahead of discovery results', () => {
  const book = two()
  const [a, b] = book.portfolios
  Object.assign(a, { mirror: 'watch', copied: [SOL, 'older'], holdings: { older: 1 } })
  Object.assign(b, { mirror: 'watch', copied: ['active', 'older'], holdings: { active: 1 } })
  assert.deepEqual(copiedMints(book, 'watch'), ['active', 'older'])
  assert.deepEqual(copiedMints(book, 'another'), [])
  const tokens = Array.from({ length: 100 }, (_, i) => ({ mint: 'token' + i }))
  const mints = marketMints(b, { mint: 'selected' }, tokens, [], now, [a]).split(',')
  assert.equal(mints.length, 96)
  for (const mint of ['selected', 'active', 'older']) assert.ok(mints.includes(mint))
})

test('inactive journals still get checkpoint observations and unchanged peers share trade timestamps', () => {
  const book = two()
  const changed = observeBook(trade(book, 0.95), rate(), now + 10)
  for (const p of changed.portfolios) assert.equal(p.ticks.at(-1).time, now + 10)
  assert.equal(observeBook(changed, rate(), now + 12), changed)
  const hour = now + 3_600_010
  const result = observeBook(activate(changed, 'main'), rate(120, hour), hour)
  assert.equal(result.portfolios[1].trades[0].checkpoints['1h'].difference, 14)
  assert.equal(result.portfolios[0].trades.length, 0)
})

test('comparison ignores earlier gains and measures returns over identical observations only', () => {
  let book = observeBook(trade(initial()), rate(200), now + 20)
  book = observeBook(createPractice(book, 'Cash', fresh(500)), rate(200), now + 25)
  book = observeBook(book, rate(310), now + 30)
  const [a, b] = book.portfolios
  const report = comparePractices(a, b, rate(310), now + 30)
  assert.equal(report.first.time, now + 25)
  assert.equal(report.first.practice, 1100)
  assert.equal(report.first.peer, 500)
  assert.equal(report.result.left, 0.1)
  assert.equal(report.result.right, 0)
  assert.equal(report.delta, 0.1)
  const recent = comparePractices(a, b, rate(310), now + 30, now + 26)
  assert.equal(recent.first.time, now + 30)
  assert.equal(recent.points.length, 1)
  const empty = comparePractices(a, b, rate(310), now + 30, now + 31)
  assert.equal(empty.points.length, 1)
  assert.equal(empty.first.time, now + 30)
  assert.equal(comparePractices(b, a, rate(310), now + 30).delta, -0.1)
  assert.equal(comparePractices(a, a, rate(310), now + 30), undefined)
  assert.equal(comparePractices(a, b, rate(310), now + 300_000), undefined)
  assert.equal(comparePractices(a, b, rate(300), now + 30), undefined)
  assert.equal(comparePractices(a, { ...b, ticks: [] }, rate(310), now + 30), undefined)
  const insight = comparisonInsight(report, 'Private name', 'Cash', known)
  assert.match(insight.summary, /SOL.*Private name.*Cash/)
  assert.deepEqual(insight.context, { topic: 'exposure' })
  assert.equal(parseContext(insight.context).topic, 'exposure')
  assert.equal(parseContext({ ...insight.context, name: 'Private name' }), undefined)
})

test('missing prices create gaps, reset removes the old comparison window, equal mixes stay neutral', () => {
  const start = two()
  const missing = observeBook(trade(start), { [USD]: rate()[USD] }, now + 65_000)
  const [a, b] = missing.portfolios
  assert.equal(a.ticks.at(-1).time, now + 65_000)
  assert.equal(b.ticks.at(-1).time, now + 5)
  assert.equal(comparePractices(a, b, { [USD]: rate()[USD] }, now + 65_000), undefined)
  const recovered = observeBook(missing, rate(110), now + 130_000)
  const report = comparePractices(...recovered.portfolios, rate(110), now + 130_000)
  assert.deepEqual(
    report.points.map((p) => p.time),
    [now + 5, now + 130_000],
  )
  const reset = observeBook(resetPractice(recovered, b.id, 200), rate(), now + 131_000)
  const next = observeBook(reset, rate(), now + 196_000)
  const neutral = comparePractices(...next.portfolios, rate(), now + 196_000)
  assert.equal(neutral.first.time, now + 131_000)
  assert.equal(neutral.delta, 0)
  assert.equal(comparisonInsight(neutral, 'A', 'B', known).context.topic, 'returns')
})

test('cross-portfolio mentor separates observed drawdowns from the final return', () => {
  const first = observeBook(trade(two()), rate(200), now + 10)
  const dip = observeBook(first, rate(50), now + 20)
  const recovery = observeBook(dip, rate(260), now + 30)
  const report = comparePractices(...recovery.portfolios, rate(260), now + 30)
  assert.equal(report.leftDrop, 0)
  assert.ok(Math.abs(report.rightDrop - 0.25) < 1e-8)
  assert.ok(report.result.right > report.result.left)
  const lesson = comparisonInsight(report, 'Main', 'Second', known)
  assert.match(lesson.summary, /25% for Second/)
  assert.deepEqual(lesson.context, { topic: 'drawdown' })
})

test('a copied token beyond the wallet refresh limit pauses only the affected comparison', () => {
  const shared = { ...wallet, omitted: 1, unverified: ['overflow'] }
  const s = { ...sessionFor(initial()), wallet: shared, mirror: wallet.address }
  assert.equal(portfolioValues({ ...s, copied: [SOL] }, rate()).comparisonReady, true)
  assert.equal(portfolioValues({ ...s, copied: ['overflow'] }, rate()).comparisonReady, false)
})
