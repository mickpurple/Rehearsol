import { cleanIntent, entrySnapshot, type Intent } from './journal.ts'
import { USD } from './tokens.ts'
import type { Trade } from './trades.ts'
import type { Token, Holdings, Quote, Prices } from './tokens.ts'
import { openLedger, recordFill, type Ledger } from './analysis.ts'
import { applyQuote, currentPrices, type Tick } from './portfolio.ts'

export type Wallet = {
  holdings: Holdings
  address: string
  omitted: number
  metadataFailed?: boolean
  unverified?: string[]
  tokens: Token[]
  time: number
}
export type Session = {
  ledger?: Ledger
  watchlist?: Token[]
  recent?: Token[]
  holdings: Holdings
  tokens: Token[]
  wallet?: Wallet
  mirror?: string
  copied?: string[]
  pendingUSD?: number
  start: number
  since: number
  ticks: Tick[]
  trades: Trade[]
  fillCount?: number
}

// Convert the budget once the first live USDC price arrives.
export function fresh(amount = 1000, previous?: Session): Session {
  return {
    watchlist: previous?.watchlist ?? [],
    recent: previous?.recent ?? [],
    wallet: previous?.wallet,
    holdings: {},
    pendingUSD: amount,
    start: amount,
    tokens: [],
    since: Date.now(),
    ticks: [],
    trades: [],
  }
}

function addToken(tokens: Token[], token: Token) {
  return tokens.some((item) => item.mint === token.mint) ? tokens : [...tokens, token]
}

// Retire schedules on load without losing completed fills or the practice ledger.
export function restoreSession(raw: string): Session {
  const saved: Session & { plans?: unknown } = JSON.parse(raw)
  delete saved.plans
  return saved
}

export function settle(
  session: Session,
  token: Token,
  quote: Quote,
  prices: Prices,
  now = Date.now(),
  intent?: Intent,
): Session {
  const holdings = applyQuote(session.holdings, quote, now)
  const marks = currentPrices(prices, now)
  if (!marks[USD]) throw Error('Refresh the USDC price first.')
  if (!marks[token.mint]) throw Error('Refresh the token price first.')
  const ledger =
    session.ledger && recordFill(session.ledger, session.holdings, holdings, quote, marks[USD].usd)
  // Realized profit on this sale is separate from its later comparison with holding.
  const realized =
    quote.input !== USD && ledger && session.ledger
      ? ledger.positions[token.mint].realized - session.ledger.positions[token.mint].realized
      : undefined
  const trade: Trade = {
    ...quote,
    filledAt: now,
    intent: cleanIntent(intent),
    entry: entrySnapshot(quote, session.holdings, holdings, marks, realized),
  }
  return {
    ...session,
    holdings,
    ledger,
    tokens: addToken(session.tokens, token),
    // Keep a monotonic count even when the visible journal reaches its limit.
    fillCount: (session.fillCount ?? session.trades.length) + 1,
    trades: [trade, ...session.trades].slice(0, 150),
  }
}

// Transactions decode a fresh wallet object. Identify the snapshot by address and read time.
export function sameWallet(a?: Wallet, b?: Wallet) {
  return a?.address === b?.address && a?.time === b?.time
}

// Refreshing the same address keeps the comparison intact.
export function watchWallet(session: Session, wallet?: Wallet): Session {
  if (wallet && wallet.address === session.wallet?.address) return { ...session, wallet }
  return { ...session, wallet, mirror: undefined, copied: undefined }
}

// Copy supported holdings only. Keep the full snapshot for future price checks.
export function mirrorWallet(
  session: Session,
  wallet: Wallet,
  total: number,
  prices: Prices,
): Session {
  const copy = fresh(total, session)
  return {
    ...copy,
    ledger: openLedger(wallet.holdings, prices, copy.since, 'copy'),
    pendingUSD: undefined,
    copied: Object.keys(wallet.holdings),
    mirror: wallet.address,
    tokens: wallet.tokens,
    holdings: { ...wallet.holdings },
  }
}
