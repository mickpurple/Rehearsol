import { rememberGaps, type WalletGap } from './wallet-history.ts'
import { observe, type WalletStatus } from './dashboard.ts'
import { fresh, restoreSession, settle, type Session } from './session.ts'
import type { Intent } from './journal.ts'
import { known, type Prices, type Quote, type Token } from './tokens.ts'

// Only discovery and the watched address are shared. Each practice has its own ledger.
type Shared = Pick<Session, 'wallet' | 'watchlist' | 'recent'>
export type Practice = Omit<Session, keyof Shared> & { id: string; name: string }
export type Book = Shared & {
  version: 2
  walletGaps?: WalletGap[]
  firstTradePrompt?: boolean
  activeId: string
  portfolios: Practice[]
}

function practice(
  { wallet, watchlist, recent, ...data }: Session,
  id: string,
  name: string,
): Practice {
  return { ...data, id, name }
}

export function newBook(session = fresh()): Book {
  const { wallet, watchlist, recent } = session
  return {
    version: 2,
    wallet,
    watchlist,
    recent,
    activeId: 'main',
    portfolios: [practice(session, 'main', 'Main portfolio')],
  }
}

export function restoreBook(raw: string): Book {
  const data = JSON.parse(raw)
  // Keep old fills, checkpoints and cost basis exactly as they were.
  const book: Book = data.version === undefined ? newBook(restoreSession(raw)) : data
  if (book.version !== 2 || !Array.isArray(book.portfolios) || !book.portfolios.length)
    throw Error('Unknown portfolio format.')
  const ids = new Set<string>()
  for (const item of book.portfolios) {
    if (
      !item.id ||
      typeof item.id !== 'string' ||
      ids.has(item.id) ||
      typeof item.name !== 'string' ||
      !item.name.trim() ||
      !Number.isFinite(item.start) ||
      !item.holdings ||
      !Array.isArray(item.trades) ||
      !Array.isArray(item.ticks) ||
      !Array.isArray(item.tokens)
    )
      throw Error('Invalid saved portfolio.')
    ids.add(item.id)
  }
  if (!ids.has(book.activeId)) book.activeId = book.portfolios[0].id
  return book
}

export function selectedPractice(book: Book) {
  return book.portfolios.find((p) => p.id === book.activeId)!
}

// Existing single-portfolio calculations see the shared state alongside the selected positions.
export function sessionFor(book: Book, item = selectedPractice(book)): Session {
  const { wallet, watchlist, recent } = book
  const { id, name, ...data } = item
  return { ...data, wallet, watchlist, recent }
}

export function changeSession(book: Book, change: (session: Session) => Session) {
  const active = selectedPractice(book)
  const session = sessionFor(book, active)
  const next = change(session)
  if (next === session) return book
  const { wallet, watchlist, recent } = next
  const portfolios = book.portfolios.map((item) => {
    if (item === active) return practice(next, item.id, item.name)
    // A new watch address must never be compared with an old copy.
    if (item.mirror && item.mirror !== wallet?.address)
      return { ...item, mirror: undefined, copied: undefined }
    return item
  })
  return { ...book, wallet, walletGaps: rememberGaps(book, wallet), watchlist, recent, portfolios }
}

export function activate(book: Book, id: string): Book {
  if (id === book.activeId || !book.portfolios.some((p) => p.id === id)) return book
  return { ...book, activeId: id }
}

// Pin the reviewed destination, but recheck the available funds against the committed ledger.
export function fillPractice(
  book: Book,
  target: Practice,
  token: Token,
  quote: Quote,
  prices: Prices,
  now: number,
  intent?: Intent,
) {
  const item = book.portfolios.find((p) => p.id === target.id)
  if (!item || item.since !== target.since) throw Error('Portfolio changed. Review a new quote.')
  const filled = changeSession(activate(book, item.id), (session) =>
    settle(session, token, quote, prices, now, intent),
  )
  return filled.firstTradePrompt ? { ...filled, firstTradePrompt: false } : filled
}

// A reset or deletion confirmed against an older view must not erase a newer trade.
export function checkEdit(book: Book, original: Practice, destructive = true) {
  const latest = book.portfolios.find((p) => p.id === original.id)
  if (
    !latest ||
    latest.since !== original.since ||
    latest.name !== original.name ||
    (destructive && latest.fillCount !== original.fillCount)
  )
    throw Error('This portfolio changed in another tab. Reopen it to review the latest activity.')
}

export function nameIssue(book: Book, name: string, exceptId?: string) {
  const trimmed = name.trim()
  if (!trimmed || trimmed.length > 32) return 'Choose a name with 1 to 32 characters.'
  if (
    book.portfolios.some((p) => p.id !== exceptId && p.name.toLowerCase() === trimmed.toLowerCase())
  )
    return 'That portfolio name is already in use.'
}

export function suggestedName(book: Book, base: string) {
  const prefix = base.trim().slice(0, 32) || 'Practice'
  let name = prefix
  for (let index = 2; nameIssue(book, name); index++) {
    const suffix = ' ' + index
    name = prefix.slice(0, 32 - suffix.length) + suffix
  }
  return name
}

export function createPractice(book: Book, name: string, session: Session): Book {
  const error = nameIssue(book, name)
  if (error) throw Error(error)
  const item = practice(session, crypto.randomUUID(), name.trim())
  return { ...book, activeId: item.id, portfolios: [...book.portfolios, item] }
}

export function renamePractice(book: Book, id: string, name: string): Book {
  const error = nameIssue(book, name, id)
  if (error) throw Error(error)
  const portfolios = book.portfolios.map((p) => (p.id === id ? { ...p, name: name.trim() } : p))
  return { ...book, portfolios }
}

export function resetPractice(book: Book, id: string, amount: number): Book {
  if (!(amount >= 1 && amount <= 1e7)) throw Error('Invalid starting balance.')
  const portfolios = book.portfolios.map((p) => {
    if (p.id !== id) return p
    const reset = fresh(amount)
    reset.since = Math.max(reset.since, p.since + 1)
    return practice(reset, id, p.name)
  })
  return { ...book, portfolios }
}

export function deletePractice(book: Book, id: string): Book {
  if (book.portfolios.length === 1) return book
  const portfolios = book.portfolios.filter((p) => p.id !== id)
  return { ...book, portfolios, activeId: book.activeId === id ? portfolios[0].id : book.activeId }
}

export function copiedMints(book: Book, address: string) {
  const active = selectedPractice(book)
  const copies = [active, ...book.portfolios.filter((p) => p !== active)]
    .filter((p) => p.mirror === address)
    .flatMap((p) => p.copied ?? [])
  return [...new Set(copies)].filter((mint) => !known[mint])
}

// Whenever a portfolio records a change, give every fully priced peer the same timestamp.
// This also catches checkpoints for positions outside the active portfolio.
export function observeBook(
  book: Book,
  prices: Prices,
  now: number,
  status: WalletStatus = 'ready',
) {
  const sessions = book.portfolios.map((item) => sessionFor(book, item))
  const marks = sessions.map((session) => {
    const funded = session.pendingUSD ? observe(session, prices, now, status) : session
    return observe(funded, prices, now, status)
  })
  const sampled = marks.some((mark, i) => mark.ticks !== sessions[i].ticks)
  const portfolios = book.portfolios.map((item, i) => {
    let next = marks[i]
    if (sampled && next.ticks === item.ticks) next = observe(next, prices, now, status, true)
    return next === sessions[i] ? item : practice(next, item.id, item.name)
  })
  return portfolios.every((item, i) => item === book.portfolios[i]) ? book : { ...book, portfolios }
}
