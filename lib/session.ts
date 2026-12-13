import type { Token, Holdings, Quote, Prices } from './tokens.ts'
import { openLedger, recordFill, type Ledger } from './analysis.ts'
import { DAY, applyQuote, nextDue, type Tick } from './portfolio.ts'

export type Wallet = {
  holdings: Holdings
  address: string
  omitted: number
  metadataFailed?: boolean
  tokens: Token[]
  time: number
}
export type Plan = { mint: string; amount: number; days: number; due: number; paused: boolean }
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
  trades: Quote[]
  plans: Plan[]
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
    plans: [],
  }
}

function addToken(tokens: Token[], token: Token) {
  return tokens.some((item) => item.mint === token.mint) ? tokens : [...tokens, token]
}

// Check the same plan is still active after waiting for its quote.
export function settle(
  session: Session,
  token: Token,
  quote: Quote,
  usdcRate: number,
  plan?: Plan,
  now = Date.now(),
): Session {
  if (plan && (!session.plans.includes(plan) || plan.paused || plan.due > now))
    throw Error('Plan changed. Please review it again.')
  const holdings = applyQuote(session.holdings, quote, now)
  return {
    ...session,
    holdings,
    ledger:
      session.ledger && recordFill(session.ledger, session.holdings, holdings, quote, usdcRate),
    tokens: addToken(session.tokens, token),
    trades: [quote, ...session.trades].slice(0, 150),
    plans: session.plans.map((p) => (p === plan ? { ...p, due: nextDue(p.due, p.days, now) } : p)),
  }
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

export function addPlan(session: Session, token: Token, plan: Plan): Session {
  if (session.plans.some((item) => item.mint === plan.mint))
    throw Error('A plan for this token already exists.')
  return { ...session, tokens: addToken(session.tokens, token), plans: [...session.plans, plan] }
}

// Resuming starts a new interval, even when the old one is overdue.
export function togglePlan(session: Session, target: Plan, now = Date.now()): Session {
  return {
    ...session,
    plans: session.plans.map((plan) =>
      plan !== target
        ? plan
        : {
            ...plan,
            paused: !plan.paused,
            due: plan.paused ? now + plan.days * DAY : plan.due,
          },
    ),
  }
}
