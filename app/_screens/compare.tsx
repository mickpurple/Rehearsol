import { holdingMints } from '@/lib/dashboard'
import { balance, date, percent, time } from '@/lib/format'
import { HoldingComparison } from '../_components/performance'
import { Chart } from '../_components/chart'
import { Balance, Rings, TokenIcon } from '../_components/ui'
import { NoWallet, Screen, type ScreenProps } from '../_components/screen'

export function Compare({ nav, portfolio }: ScreenProps) {
  const { practice, actual, comparisonReady, session } = portfolio
  const delta = practice.total - actual.total
  // Compare observations only when both portfolios were priced together.
  const paired = session.ticks.filter((point) => point.wallet !== undefined)
  const hero = (
    <>
      <h1 className="title">Compare</h1>
      {comparisonReady && !nav.hidden && (
        <>
          <Balance value={Math.abs(delta)} />
          <div className="intro">
            {Math.abs(delta) < 0.005
              ? 'Portfolios are even'
              : delta > 0
                ? 'More in practice'
                : 'More in your wallet'}
          </div>
          {paired.length >= 2 && (
            <Chart
              values={paired.map((point) => point.practice)}
              other={paired.map((point) => point.wallet!)}
              times={paired.map((point) => point.time)}
              label="Practice and wallet observations"
            />
          )}
        </>
      )}
    </>
  )
  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      <Comparison nav={nav} portfolio={portfolio} />
    </Screen>
  )
}

function Comparison({ nav, portfolio }: ScreenProps) {
  const { session, wallet, prices, tokens, linked, practice, actual } = portfolio
  if (!wallet) return <NoWallet onAdd={() => nav.open({ kind: 'wallet' })} />
  if (portfolio.walletStatus !== 'ready' || portfolio.incomplete) return null
  if (!linked)
    return (
      <div className="empty">
        <Rings />
        <h2>Start from the same balance</h2>
        <p>
          Copy the supported assets from your watch-only wallet. Compare both portfolios from that
          point on.
        </p>
        <button className="primary wide" onClick={() => nav.open({ kind: 'mirror' })}>
          Review wallet copy
        </button>
      </div>
    )
  if (practice.missing || actual.missing) return <p>Waiting for prices for all holdings.</p>

  // A sold position can still be present on the other side.
  const mints = new Set([...holdingMints(session.holdings), ...holdingMints(wallet.holdings)])
  return (
    <>
      <div className="totals">
        <button onClick={() => nav.go('Home', false)}>
          Practice<b>{balance(practice.total, nav.hidden)}</b>
          {!nav.hidden && (
            <small>{percent(practice.total - session.start, session.start)} since copy</small>
          )}
        </button>
        <button onClick={() => nav.go('Home', true)}>
          Watch only<b>{balance(actual.total, nav.hidden)}</b>
          {!nav.hidden && (
            <small>{percent(actual.total - session.start, session.start)} since copy</small>
          )}
        </button>
      </div>
      <p className="note">
        Both started with {balance(session.start, nav.hidden)} on {date(session.since)}. Wallet
        changes include deposits and withdrawals.
      </p>
      <HoldingComparison nav={nav} portfolio={portfolio} />
      <h2>Holdings difference</h2>
      <div className="group">
        {[...mints].map((mint) => {
          const difference =
            ((session.holdings[mint] || 0) - (wallet.holdings[mint] || 0)) * prices[mint].usd
          const token = tokens[mint]
          return (
            <button className="row" key={mint} onClick={() => nav.select(token)}>
              <TokenIcon token={token} />
              <span>
                {token.name}
                <small>{token.symbol}</small>
              </span>
              <b>
                {!nav.hidden && difference > 0 ? '+' : ''}
                {balance(difference, nav.hidden)}
              </b>
            </button>
          )
        })}
      </div>
      <p className="note">
        Practice minus watch-only wallet. Wallet snapshot at {time(wallet.time)}.{' '}
        {wallet.omitted ? wallet.omitted + ' assets omitted.' : ''}
      </p>
    </>
  )
}
