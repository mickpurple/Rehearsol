import { dueCheckpoint, markCheckpoints } from './journal.ts'
import { sample, startingUnits, valueOf } from './portfolio.ts'
import { analyze, openLedger } from './analysis.ts'
import { tradeMint, type Trade } from './trades.ts'
import type { Session, Wallet } from './session.ts'
import { known, USD, type Holdings, type Prices, type Token } from './tokens.ts'

// The market route already includes core tokens. Prioritize holdings over search results.
export function marketMints(
  session: Session,
  selected: Token | undefined,
  results: Token[],
  trades: Trade[] = [],
  now = Date.now(),
  peers: Session[] = [],
) {
  const mints = new Set([
    ...(selected ? [selected.mint] : []),
    ...Object.keys(session.holdings),
    ...Object.keys(session.wallet?.holdings ?? {}),
    ...peers.flatMap((p) => Object.keys(p.holdings)),
    ...Object.keys(session.ledger?.positions ?? {}).filter(
      (mint) => session.ledger?.positions[mint].openingUnits,
    ),
    ...trades.map(tradeMint),
    ...[session, ...peers].flatMap((p) =>
      p.trades.filter((trade) => dueCheckpoint(trade, now)).map(tradeMint),
    ),
    ...peers.flatMap((p) =>
      Object.keys(p.ledger?.positions ?? {}).filter(
        (mint) => p.ledger?.positions[mint].openingUnits,
      ),
    ),
    ...results.map((token) => token.mint),
  ])
  return [...mints]
    .filter((mint) => !known[mint])
    .slice(0, 96)
    .sort()
    .join(',')
}

export type WalletStatus = 'ready' | 'refreshing' | 'failed'

// Keep raw balances in the session. Only show rows with usable token details.
export function supportedWallet(session: Session, prices: Prices): Wallet | undefined {
  const wallet = session.wallet
  if (!wallet) return
  const holdings: Holdings = {}
  let omitted = wallet.omitted
  for (const [mint, amount] of Object.entries(wallet.holdings)) {
    const described = wallet.tokens.some((token) => token.mint === mint)
    if (known[mint] || (described && (prices[mint] || session.copied?.includes(mint))))
      holdings[mint] = amount
    else omitted++
  }
  return { ...wallet, holdings, omitted }
}

export function portfolioValues(session: Session, prices: Prices, status: WalletStatus = 'ready') {
  const wallet = supportedWallet(session, prices)
  const practice = valueOf(session.holdings, prices)
  const actual = valueOf(wallet?.holdings ?? {}, prices)
  const linked = !!wallet && session.mirror === wallet.address
  // A copied token still held on chain may have disappeared from the display list.
  const incomplete =
    !!wallet &&
    (!!wallet.metadataFailed ||
      !!session.copied?.some(
        (mint) =>
          wallet.unverified?.includes(mint) ||
          (session.wallet?.holdings[mint] && !wallet.holdings[mint]),
      ))
  const walletReady = !!wallet && !incomplete && !actual.missing && status === 'ready'
  const comparisonReady = linked && walletReady && !practice.missing
  return { wallet, practice, actual, linked, incomplete, walletReady, comparisonReady }
}

// Disconnecting a wallet leaves its independent practice positions in place.
export function hasActivity(session: Session) {
  return (
    session.trades.length > 0 ||
    !!session.mirror ||
    Object.keys(session.holdings).some((mint) => mint !== USD)
  )
}

// Only call this with a current USDC rate. A new budget converts exactly once.
export function observe(
  session: Session,
  prices: Prices,
  now = Date.now(),
  status: WalletStatus = 'ready',
  paired = false,
): Session {
  if (session.pendingUSD) {
    const units = startingUnits(session.pendingUSD, prices[USD].usd)
    const holdings = { [USD]: units }
    const ledger = openLedger(holdings, prices, session.since, 'budget', session.pendingUSD)
    return { ...session, pendingUSD: undefined, holdings, ledger }
  }

  // A closed token can reach a checkpoint even if another position is unpriced.
  const trades = markCheckpoints(session.trades, prices, now)
  if (trades !== session.trades) session = { ...session, trades }

  // A partial price feed would create a false dip in the chart.
  const { practice, actual, comparisonReady } = portfolioValues(session, prices, status)
  // Old sessions lack historical entry prices. Start a dated breakdown at the first full mark.
  if (!session.ledger && !practice.missing && practice.total > 0)
    session = { ...session, ledger: openLedger(session.holdings, prices, now, 'snapshot') }
  // Record each benchmark only when it is complete. A wallet outage cannot block practice.
  if (practice.missing) return session
  // Starting a wallet read is not a new price observation. Keep recording
  // genuine practice changes and paired samples while the request is pending.
  const last = session.ticks.at(-1)
  const held = analyze(session, prices)?.held
  if (
    !paired &&
    status === 'refreshing' &&
    last?.wallet !== undefined &&
    last.practice === practice.total &&
    last.held === held
  )
    return session
  const ticks = sample(
    session.ticks,
    {
      time: now,
      practice: practice.total,
      held,
      wallet: comparisonReady ? actual.total : undefined,
    },
    paired,
  )
  return ticks === session.ticks ? session : { ...session, ticks }
}

// Put the practice funding token below the other positions.
export function holdingMints(holdings: Holdings) {
  return Object.keys(holdings).sort((a, b) => Number(a === USD) - Number(b === USD))
}
