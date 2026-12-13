import { sample, startingUnits, valueOf } from './portfolio.ts'
import type { Session, Wallet } from './session.ts'
import { known, USD, type Holdings, type Prices, type Token } from './tokens.ts'

// The market route already includes core tokens. Prioritize holdings over search results.
export function marketMints(session: Session, selected: Token | undefined, results: Token[]) {
  const mints = new Set([
    ...Object.keys(session.holdings),
    ...session.plans.map((plan) => plan.mint),
    ...Object.keys(session.wallet?.holdings ?? {}),
    ...(selected ? [selected.mint] : []),
    ...results.map((token) => token.mint),
  ])
  return [...mints]
    .filter((mint) => !known[mint])
    .slice(0, 96)
    .sort()
    .join(',')
}

// Once copied, an asset must stay in the comparison even if its price disappears.
export function supportedWallet(session: Session, prices: Prices): Wallet | undefined {
  const wallet = session.wallet
  if (!wallet) return
  const holdings: Holdings = {}
  let omitted = wallet.omitted
  for (const [mint, amount] of Object.entries(wallet.holdings)) {
    if (known[mint] || prices[mint] || session.copied?.includes(mint)) holdings[mint] = amount
    else omitted++
  }
  return { ...wallet, holdings, omitted }
}

export function portfolioValues(session: Session, prices: Prices) {
  const wallet = supportedWallet(session, prices)
  const practice = valueOf(session.holdings, prices)
  const actual = valueOf(wallet?.holdings ?? {}, prices)
  const linked = !!wallet && session.mirror === wallet.address
  return { wallet, practice, actual, linked }
}

// Disconnecting a wallet leaves its independent practice positions in place.
export function hasActivity(session: Session) {
  return (
    session.trades.length > 0 ||
    !!session.mirror ||
    session.plans.length > 0 ||
    Object.keys(session.holdings).some((mint) => mint !== USD)
  )
}

// Only call this with a current USDC rate. A new budget converts exactly once.
export function observe(session: Session, prices: Prices, now = Date.now()): Session {
  if (session.pendingUSD) {
    const units = startingUnits(session.pendingUSD, prices[USD].usd)
    return { ...session, pendingUSD: undefined, holdings: { [USD]: units } }
  }

  // A partial price feed would create a false dip in the chart.
  const { practice, actual, linked } = portfolioValues(session, prices)
  if (practice.missing || (linked && actual.missing)) return session
  const ticks = sample(session.ticks, {
    time: now,
    practice: practice.total,
    wallet: linked ? actual.total : undefined,
  })
  return ticks === session.ticks ? session : { ...session, ticks }
}

// Put the practice funding token below the other positions.
export function holdingMints(holdings: Holdings) {
  return Object.keys(holdings).sort((a, b) => Number(a === USD) - Number(b === USD))
}
