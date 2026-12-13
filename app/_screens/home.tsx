import {
  ArrowRightLeft,
  ArrowUpRight,
  CalendarPlus,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  History,
} from 'lucide-react'
import { holdingMints } from '@/lib/dashboard'
import { date, money, number, short, time } from '@/lib/format'
import { core, known, SOL, USD } from '@/lib/tokens'
import { Chart } from '../_components/chart'
import { Balance, Change, Rings } from '../_components/ui'
import { Modes, NoWallet, Screen, type ScreenProps } from '../_components/screen'
import { Credit, PriceRow } from '../_components/token-list'
import { useChart } from '../_hooks/use-market'

const featured = core.filter((token) => token.mint !== USD).slice(0, 3)

export function Home({ nav, portfolio }: ScreenProps) {
  const { wallet, practice, actual, session, prices, tokens, canMirror } = portfolio
  const holdings = nav.real ? (wallet?.holdings ?? {}) : session.holdings
  const mints = holdingMints(holdings)
  const missing = nav.real ? actual.missing : practice.missing
  const hero = (
    <>
      <Modes nav={nav} hasWallet={!!wallet} />
      {(!nav.real || wallet) && <Overview nav={nav} portfolio={portfolio} />}
    </>
  )

  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      {nav.real && !wallet ? (
        <NoWallet onAdd={() => nav.open({ kind: 'wallet' })} />
      ) : (
        <>
          {nav.real && wallet ? (
            <>
              <button
                className="primary wide"
                disabled={!canMirror}
                onClick={() => nav.open({ kind: 'mirror' })}
              >
                <Copy /> Mirror into practice
              </button>
              <p className="note">
                Watch-only wallet ·{' '}
                {wallet.omitted ? wallet.omitted + ' unsupported or unpriced assets omitted. ' : ''}
                No trades or transfers.
              </p>
            </>
          ) : (
            <div className="actions">
              <button className="primary" onClick={() => nav.pick('buy')}>
                <ArrowRightLeft /> Practice trade
              </button>
              <button className="secondary" onClick={() => nav.pick('plan')}>
                <CalendarPlus /> New plan
              </button>
            </div>
          )}
          <button className="compareLink" onClick={() => nav.go('Compare')}>
            <Rings />
            Compare with {nav.real ? 'practice' : 'wallet'}
            <ArrowUpRight />
          </button>
          <div className="heading">
            <h2>Holdings</h2>
            {!nav.real && (
              <button className="link" onClick={() => nav.open({ kind: 'history' })}>
                <History /> History
              </button>
            )}
          </div>
          {missing > 0 && <p className="note">{missing} holding(s) awaiting prices.</p>}
          {mints.map((mint) => (
            <PriceRow
              key={mint}
              token={tokens[mint]}
              price={prices[mint]}
              quantity={holdings[mint]}
              hidden={nav.hidden}
              onSelect={nav.select}
            />
          ))}
          {!mints.length && (
            <p className="note">
              {nav.real ? 'No supported tokens in this wallet.' : 'Waiting for the USDC rate…'}
            </p>
          )}
          {mints.length <= 1 && (
            <>
              <div className="heading">
                <h3>Markets · 24h</h3>
                <button className="link" onClick={() => nav.go('Explore')}>
                  See all <ChevronRight />
                </button>
              </div>
              {featured.map((token) => (
                <PriceRow
                  key={token.mint}
                  token={token}
                  price={prices[token.mint]}
                  onSelect={nav.select}
                />
              ))}
            </>
          )}
          <Credit />
        </>
      )}
    </Screen>
  )
}

function Overview({ nav, portfolio }: ScreenProps) {
  const { real, hidden } = nav
  const { session, prices, actual, practice, wallet, linked, touched } = portfolio
  const valuation = real ? actual : practice
  const delta = practice.total - session.start
  const sol = prices[SOL]
  // Show the SOL market until there are enough observations for a portfolio chart.
  const showHistory = session.ticks.length > 1 && (real ? linked : touched)
  const chart = useChart(!real && !showHistory ? SOL : undefined, nav.retry)

  return (
    <>
      <div className="eyeline">
        {real ? 'Wallet' : 'Virtual'} balance
        <button aria-label={hidden ? 'Show amounts' : 'Hide amounts'} onClick={nav.toggleHidden}>
          {hidden ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {hidden ? (
        <h1>••••••</h1>
      ) : valuation.missing || (!real && session.pendingUSD) ? (
        <h1>—</h1>
      ) : (
        <Balance value={valuation.total} />
      )}
      {real && wallet ? (
        <p className="tiny">
          Watch only · {short(wallet.address)} · {time(wallet.time)}
        </p>
      ) : !touched ? (
        <div className="intro">
          <span>
            {hidden
              ? 'Virtual USDC'
              : session.pendingUSD
                ? 'Getting USDC rate…'
                : 'Started with ' + money(session.start).split('.')[0]}
          </span>
          <button className="link" onClick={() => nav.open({ kind: 'balance' })}>
            Change balance
          </button>
        </div>
      ) : (
        !practice.missing &&
        !hidden && (
          <div className="intro">
            <Change
              value={delta}
              label={
                money(Math.abs(delta)) +
                ' (' +
                number(Math.abs((delta / session.start) * 100), 2) +
                '%)'
              }
            />
            since start
          </div>
        )
      )}
      {showHistory ? (
        <>
          <small className="chartLabel">Portfolio · since {date(session.since)}</small>
          <Chart
            values={session.ticks.map((point) =>
              real ? (point.wallet ?? actual.total) : point.practice,
            )}
            label="Portfolio observations since start"
          />
        </>
      ) : (
        !real && (
          <button className="marketChart" onClick={() => nav.select(known[SOL])}>
            <span>
              SOL · 24h · {sol && money(sol.usd, true)} <ChevronRight />
            </span>
            {chart ? (
              <Chart values={chart} label="Solana price over the last day" />
            ) : (
              <div className="nochart">Loading SOL chart…</div>
            )}
          </button>
        )
      )}
    </>
  )
}
