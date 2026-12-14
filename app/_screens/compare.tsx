import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { comparePractices } from '@/lib/compare-practices'
import { ComparisonPicker, PeerDifference, PeerResults } from './peer-comparison'
import { patternInsight, portfolioInsight } from '@/lib/insights'
import { MentorCard } from '../_components/mentor-card'
import { activate } from '@/lib/portfolios'
import { holdingMints } from '@/lib/dashboard'
import { balance, date, percent, short, signedMoney, time } from '@/lib/format'
import { known, USD } from '@/lib/tokens'
import { Chart } from '../_components/chart'
import { TradeList } from '../_components/trade-list'
import { Balance, Rings, TokenIcon } from '../_components/ui'
import { NoWallet, Privacy, Screen, type ScreenProps } from '../_components/screen'
import { comparisons } from '../_hooks/use-navigation'

export function Compare({ nav, portfolio }: ScreenProps) {
  const view = nav.comparison
  const peer =
    view === 'Portfolio' ? portfolio.peers.find((p) => p.id === nav.benchmarkId) : undefined
  const report =
    peer && portfolio.live && !nav.hidden
      ? comparePractices(portfolio.current, peer, portfolio.prices, portfolio.now)
      : undefined
  const hero = (
    <>
      <div className="titleRow">
        <h1 className="title">Compare</h1>
        <Privacy nav={nav} />
      </div>
      <div className="chips segmented" role="group" aria-label="Comparison">
        {comparisons.map((name) => (
          <button key={name} aria-pressed={view === name} onClick={() => nav.compare(name)}>
            {name}
          </button>
        ))}
      </div>
      {portfolio.peers.length > 0 && (
        <ComparisonPicker nav={nav} portfolio={portfolio} peer={peer} />
      )}
      {peer ? (
        <PeerDifference
          now={portfolio.now}
          name={portfolio.current.name}
          report={report}
          peer={peer}
        />
      ) : (
        view !== 'Trades' && <Difference nav={nav} portfolio={portfolio} />
      )}
    </>
  )
  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      {peer ? (
        <PeerResults nav={nav} portfolio={portfolio} peer={peer} report={report} />
      ) : view === 'Wallet' ? (
        <WalletComparison nav={nav} portfolio={portfolio} />
      ) : view === 'Trades' ? (
        <TradeHistory nav={nav} portfolio={portfolio} />
      ) : (
        <PortfolioComparison nav={nav} portfolio={portfolio} />
      )}
    </Screen>
  )
}

function Difference({ nav, portfolio }: ScreenProps) {
  const { practice, actual, comparisonReady, session, analysis, live } = portfolio
  const wallet = nav.comparison === 'Wallet'
  const delta = wallet ? practice.total - actual.total : analysis?.impact
  if (
    !live ||
    nav.hidden ||
    delta === undefined ||
    (wallet ? !comparisonReady : !portfolio.touched)
  )
    return null

  // Older observations have no holding benchmark. Never backfill them with today's prices.
  const key = wallet ? 'wallet' : 'held'
  const paired = session.ticks.filter((point) => point[key] !== undefined)
  const even = Math.abs(delta) < 0.005
  let caption = wallet ? 'Portfolios are even' : 'Even with holding'
  if (!even && wallet) caption = delta > 0 ? 'More in practice' : 'More in your wallet'
  if (!even && !wallet) caption = delta > 0 ? 'Ahead of holding' : 'Behind holding'
  return (
    <>
      <Balance value={Math.abs(delta)} />
      <div className="intro">
        {!wallet && analysis?.held && !even ? (
          <span className="tag">{percent(delta, analysis.held)}</span>
        ) : null}
        <span>{caption}</span>
      </div>
      {paired.length >= 2 && (
        <Chart
          now={portfolio.now}
          names={['Practice', wallet ? 'Wallet' : 'If held']}
          values={paired.map((point) => point.practice)}
          other={paired.map((point) => point[key]!)}
          times={paired.map((point) => point.time)}
          steps={paired.map((point) => point.step)}
          label={wallet ? 'Practice and wallet observations' : 'Practice and unchanged holdings'}
        />
      )}
    </>
  )
}

function Totals({ nav, portfolio, other, start }: ScreenProps & { other: number; start: number }) {
  const wallet = nav.comparison === 'Wallet'
  const practice = portfolio.practice.total
  const label = wallet ? 'since copy' : 'since start'
  return (
    <div className="totals">
      <button onClick={() => nav.go('Home', false)}>
        {portfolio.peers.length ? portfolio.current.name : 'Practice'}
        <b>{balance(practice, nav.hidden)}</b>
        {!nav.hidden && (
          <small>
            {percent(practice - start, start)} {label}
          </small>
        )}
      </button>
      <button onClick={() => (wallet ? nav.go('Home', true) : nav.open({ kind: 'held' }))}>
        {wallet ? 'Watch only' : 'If held'}
        <b>{balance(other, nav.hidden)}</b>
        {!nav.hidden && (
          <small>
            {percent(other - start, start)} {label}
          </small>
        )}
      </button>
    </div>
  )
}

function FirstTrade({ nav }: Pick<ScreenProps, 'nav'>) {
  return (
    <div className="empty">
      <Rings />
      <h2>What if you just held?</h2>
      <p>Make a practice trade to see how it compares with keeping what you started with.</p>
      <button className="primary wide" onClick={() => nav.go('Explore', false)}>
        Explore tokens
      </button>
    </div>
  )
}

function positionLabel(units: number, opening: number) {
  if (!units) return 'Closed'
  if (!opening) return 'Bought'
  if (units === opening) return 'Traded'
  return units > opening ? 'Increased' : 'Reduced'
}

function PortfolioComparison({ nav, portfolio }: ScreenProps) {
  const { analysis, tokens, session, live } = portfolio
  if (!portfolio.touched) return <FirstTrade nav={nav} />
  if (!live || analysis?.held === undefined || analysis.impact === undefined)
    return <p className="note">Waiting for prices for your current and starting holdings.</p>
  const { held, since, start, origin, rows } = analysis
  const drivers = rows
    .filter((row) =>
      row.mint === USD
        ? Math.abs(row.impact!) >= 0.005
        : row.units !== row.openingUnits || row.realized !== 0,
    )
    .sort((a, b) => Math.abs(b.impact!) - Math.abs(a.impact!))
  return (
    <>
      <Totals nav={nav} portfolio={portfolio} other={held} start={start} />
      <p className="note">
        Both started with {balance(start, nav.hidden)} on {date(since)} at {time(since)}.{' '}
        {origin === 'budget' && '“If held” keeps your original USDC at today’s price.'}
        {origin === 'copy' &&
          '“If held” keeps the original wallet copy and ignores later transfers.'}
        {origin === 'snapshot' &&
          '“If held” uses your first fully priced snapshot. Earlier costs are unknown.'}
      </p>
      {!nav.hidden && <MentorCard insight={portfolioInsight(analysis, tokens, false)} />}
      {drivers.length > 0 && (
        <>
          <div className="heading">
            <h2>Impact by token</h2>
            <button className="link" onClick={() => nav.open({ kind: 'analysis' })}>
              Profit &amp; loss <ArrowUpRight />
            </button>
          </div>
          <div className="group">
            {drivers.map((row) => {
              const token = tokens[row.mint]
              return (
                <button className="row" key={row.mint} onClick={() => nav.select(token)}>
                  <TokenIcon token={token} />
                  <span>
                    {token.symbol}
                    {!known[row.mint] && <small className="mint">{short(row.mint)}</small>}
                    <small>{positionLabel(row.units, row.openingUnits)}</small>
                  </span>
                  <b>{nav.hidden ? '••••' : signedMoney(row.impact)}</b>
                  <ChevronRight />
                </button>
              )
            })}
          </div>
        </>
      )}
      {session.trades.length ? (
        <button className="compareLink" onClick={() => nav.compare('Trades')}>
          <Rings /> Compare individual trades <ChevronRight />
        </button>
      ) : (
        <FirstTrade nav={nav} />
      )}
    </>
  )
}

function TradeHistory({ nav, portfolio }: ScreenProps) {
  const { page, pages, trades } = portfolio.history
  if (!trades.length) return <FirstTrade nav={nav} />
  function turn(next: number) {
    nav.setTradePage(next)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <p className="note">
        Each trade compares what you received with what you gave up, at today’s prices. Later trades
        are ignored.
      </p>
      {!nav.hidden && page === 0 && (
        <MentorCard insight={patternInsight(portfolio.session.trades)} />
      )}
      <div className="caption">
        <span>Practice trades</span>
        <span>vs holding</span>
      </div>
      <TradeList nav={nav} portfolio={portfolio} trades={trades} />
      {pages > 1 && (
        <div className="caption">
          <button className="link" disabled={page === 0} onClick={() => turn(page - 1)}>
            <ChevronLeft /> Newer
          </button>
          {page + 1} / {pages}
          <button className="link" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>
            Older <ChevronRight />
          </button>
        </div>
      )}
      <button className="compareLink" onClick={() => nav.open({ kind: 'analysis' })}>
        <Rings /> Portfolio profit &amp; loss <ChevronRight />
      </button>
    </>
  )
}

function WalletComparison({ nav, portfolio }: ScreenProps) {
  const { session, wallet, prices, tokens, linked, practice, actual } = portfolio
  if (!wallet) return <NoWallet onAdd={() => nav.open({ kind: 'wallet' })} />
  if (portfolio.walletStatus !== 'ready' || portfolio.incomplete) return null
  if (!linked) {
    const copies = portfolio.peers.filter((p) => p.mirror === wallet.address)
    if (copies.length)
      return (
        <>
          <h2>Compare with a wallet copy</h2>
          <p className="note">Choose a practice portfolio that started from this wallet.</p>
          <div className="group">
            {copies.map((p) => (
              <button
                className="row"
                key={p.id}
                onClick={() => portfolio.save((book) => activate(book, p.id))}
              >
                <span>
                  {p.name}
                  <small>
                    Copied {date(p.since)} at {time(p.since)}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </>
      )
    return (
      <div className="empty">
        <Rings />
        <h2>Start from the same balance</h2>
        <p>
          Create a new practice portfolio from your watched wallet. Your other portfolios stay
          unchanged.
        </p>
        <button className="primary wide" onClick={() => nav.open({ kind: 'mirror' })}>
          Review wallet copy
        </button>
      </div>
    )
  }
  if (!portfolio.live || practice.missing || actual.missing)
    return <p>Waiting for prices for all holdings.</p>

  // A sold position can still be present on the other side.
  const mints = new Set([...holdingMints(session.holdings), ...holdingMints(wallet.holdings)])
  return (
    <>
      <Totals nav={nav} portfolio={portfolio} other={actual.total} start={session.start} />
      <p className="note">
        Both started with {balance(session.start, nav.hidden)} on {date(session.since)}. Wallet
        changes include deposits and withdrawals.
      </p>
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
              <b>{nav.hidden ? '••••' : signedMoney(difference)}</b>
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
