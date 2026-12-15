import { useState } from 'react'
import { initialRange, periodStart, rangeEnd } from '@/lib/timeline'
import { ArrowRight, ArrowRightLeft, ArrowUpRight, Copy, Pencil, X } from 'lucide-react'
import { portfolioInsight } from '@/lib/insights'
import { MentorCard } from '../_components/mentor-card'
import { holdingMints } from '@/lib/dashboard'
import { money, short, time, signedMoney, periodLabel } from '@/lib/format'
import { core, USD } from '@/lib/tokens'
import { Chart } from '../_components/chart'
import { Balance, Change, Rings, Spark } from '../_components/ui'
import { TradeList } from '../_components/trade-list'
import { Modes, Privacy, NoWallet, Screen, type ScreenProps } from '../_components/screen'
import { PriceRow } from '../_components/token-list'

const featured = core.filter((token) => token.mint !== USD).slice(0, 3)

export function Home({ nav, portfolio }: ScreenProps) {
  const { wallet, practice, actual, session, prices, tokens, canMirror } = portfolio
  const holdings = nav.real ? (wallet?.holdings ?? {}) : session.holdings
  const mints = holdingMints(holdings)
  const missing = nav.real ? actual.missing : practice.missing
  const hasCopy = wallet && portfolio.peers.some((p) => p.mirror === wallet.address)
  function reviewWallet() {
    if (portfolio.linked) nav.go('Review')
    else if (!wallet) nav.open({ kind: 'wallet' })
    else if (hasCopy) nav.open({ kind: 'copies' })
    else nav.open({ kind: 'mirror' })
  }
  const hero = (
    <>
      <div className="modeRow">
        <Modes nav={nav} portfolio={portfolio} />
        {!nav.real && <Privacy nav={nav} />}
      </div>
      {(!nav.real || wallet) && <Overview nav={nav} portfolio={portfolio} />}
    </>
  )

  const noWallet = nav.real && !wallet
  const actions = !noWallet && (
    <>
      {nav.real && wallet ? (
        <>
          <button
            className="primary wide"
            disabled={!canMirror}
            onClick={() => nav.open({ kind: 'mirror' })}
          >
            <Copy /> Copy to practice
          </button>
          <p className="note watchNote">
            {wallet.omitted ? wallet.omitted + ' unsupported or unpriced assets omitted. ' : ''}
            Your wallet stays read-only.
          </p>
        </>
      ) : (
        <div className="actions">
          <button className="primary" onClick={nav.pick}>
            <ArrowRightLeft /> Practice trade
          </button>
          <button className="secondary" onClick={() => nav.go('Review')}>
            <Rings /> Review
          </button>
        </div>
      )}
      {!nav.real && portfolio.book.firstTradePrompt && (
        <div className="firstTrade">
          <div>
            Ready for your first practice trade?
            <br />
            <button className="link" onClick={() => nav.go('Explore')}>
              Explore tokens <ArrowRight />
            </button>
          </div>
          <button
            aria-label="Dismiss first trade prompt"
            className="round"
            onClick={() =>
              void portfolio.save((book) => ({ ...book, firstTradePrompt: false }), 'edit')
            }
          >
            <X />
          </button>
        </div>
      )}
    </>
  )

  return (
    <Screen
      nav={nav}
      portfolio={portfolio}
      hero={hero}
      actions={actions}
      layout={noWallet ? 'compact' : 'split'}
    >
      {noWallet ? (
        <NoWallet onAdd={() => nav.open({ kind: 'wallet' })} />
      ) : (
        <>
          <div className="heading">
            <h2>Holdings</h2>
            {!nav.real && portfolio.touched && (
              <button className="link" onClick={() => nav.open({ kind: 'analysis' })}>
                Profit &amp; loss <ArrowUpRight />
              </button>
            )}
          </div>
          {missing > 0 && portfolio.live && !portfolio.refreshing && (
            <button className="warn" onClick={nav.refresh}>
              Missing prices for {missing} {missing === 1 ? 'holding' : 'holdings'}. Retry prices
            </button>
          )}
          <div className="group">
            {mints.map((mint) => (
              <PriceRow
                refreshing={portfolio.refreshing}
                key={mint}
                token={tokens[mint]}
                price={prices[mint]}
                quantity={holdings[mint]}
                profit={
                  !nav.real && mint !== USD
                    ? portfolio.analysis?.rows.find((row) => row.mint === mint)?.profit
                    : undefined
                }
                hidden={nav.hidden}
                onSelect={nav.select}
              />
            ))}
          </div>
          {!nav.real &&
            !nav.hidden &&
            portfolio.live &&
            portfolio.analysis &&
            session.trades.length > 0 && (
              <MentorCard insight={portfolioInsight(portfolio.analysis, tokens, true)} />
            )}
          {!mints.length && (nav.real || portfolio.live) && (
            <p className="note">
              {nav.real ? 'No supported tokens in this wallet.' : 'Waiting for the USDC rate…'}
            </p>
          )}
          {mints.length <= 1 && (
            <>
              <div className="heading">
                <h2 aria-label="Markets · 24h">Markets</h2>
                <button className="link" onClick={() => nav.go('Explore')}>
                  See all <ArrowUpRight />
                </button>
              </div>
              <div className="group">
                {featured.map((token) => (
                  <PriceRow
                    refreshing={portfolio.refreshing}
                    key={token.mint}
                    token={token}
                    price={prices[token.mint]}
                    retry={nav.retry}
                    onSelect={nav.select}
                  />
                ))}
              </div>
            </>
          )}
          {nav.real ? (
            <button className="compareCard" onClick={reviewWallet}>
              <Rings />
              <span>
                <strong>
                  {portfolio.linked || hasCopy ? 'Review wallet copy' : 'Try a wallet copy'}
                </strong>
                {portfolio.linked
                  ? 'See how your practice choices compare with this wallet.'
                  : hasCopy
                    ? 'Choose a practice copy to compare with this wallet.'
                    : 'Make a practice copy to see how your choices play out.'}
              </span>
              <Spark />
            </button>
          ) : session.trades.length ? (
            <>
              <div className="heading">
                <h2>Latest trade</h2>
                <button className="link" onClick={nav.showHistory}>
                  All trades <ArrowUpRight />
                </button>
              </div>
              <TradeList nav={nav} portfolio={portfolio} trades={session.trades.slice(0, 1)} />
            </>
          ) : (
            <button className="compareLink" onClick={reviewWallet}>
              <Rings /> Compare with wallet <ArrowRight />
            </button>
          )}
        </>
      )}
    </Screen>
  )
}

function Overview({ nav, portfolio }: ScreenProps) {
  const { real, hidden } = nav
  const { session, actual, practice, wallet, linked, touched } = portfolio
  const valuation = real ? actual : practice
  // Until the portfolio has history, the market rows carry the price charts.
  const history = real ? session.ticks.filter((point) => point.wallet !== undefined) : session.ticks
  const [range, setRange] = useState(() => initialRange(history))
  const showHistory = !hidden && history.length > 0 && (real ? linked : touched)
  const end = rangeEnd(history, portfolio.now)
  const first = periodStart(history, range, end, real ? 'wallet' : undefined)
  const initial = real ? first?.wallet : range === 'All' ? session.start : first?.practice
  const delta = initial === undefined ? undefined : valuation.total - initial
  const change = !hidden &&
    !valuation.missing &&
    (real ? linked && portfolio.walletReady : touched) && (
      <div className="intro">
        {delta !== undefined && initial !== undefined ? (
          <>
            {initial > 0 && <Change value={(delta / initial) * 100} />}
            <span>
              {signedMoney(delta)} {periodLabel(range, first?.time ?? session.since, end)}
            </span>
          </>
        ) : (
          'Waiting for another reading'
        )}
      </div>
    )

  return (
    <>
      <h1 className="amount">
        {hidden ? (
          '••••••'
        ) : valuation.missing || (real ? portfolio.incomplete : session.pendingUSD) ? (
          '—'
        ) : (
          <Balance value={valuation.total} />
        )}
      </h1>
      {real && wallet ? (
        <div className="intro">
          <Privacy nav={nav} /> {short(wallet.address)} <span>·</span> {time(wallet.time)}
        </div>
      ) : !touched ? (
        <div className="intro">
          <span title={hidden ? undefined : 'Started with ' + money(session.start)}>
            {!hidden && session.pendingUSD ? 'Getting USDC rate…' : 'Virtual funds'}
          </span>
          <span>•</span>
          <button
            className="link"
            onClick={() => nav.open({ kind: 'balance', id: portfolio.current.id })}
          >
            <Pencil /> Edit balance
          </button>
        </div>
      ) : (
        change
      )}
      {real && showHistory && change}
      {showHistory && (
        <Chart
          values={history.map((point) => (real ? point.wallet! : point.practice))}
          label={real ? 'wallet observations' : 'practice observations'}
          names={[real ? 'Wallet' : 'Practice']}
          range={range}
          setRange={setRange}
          now={end}
          times={history.map((point) => point.time)}
          steps={history.map((point) => point.step)}
        />
      )}
    </>
  )
}
