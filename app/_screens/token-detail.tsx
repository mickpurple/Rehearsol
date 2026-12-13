import { useEffect } from 'react'
import { CalendarPlus, ChevronRight, Copy, Layers, Star } from 'lucide-react'
import { remember, riskNotes, toggleWatch } from '@/lib/discovery'
import { money, quantity, short, time } from '@/lib/format'
import { known, USD, type Token } from '@/lib/tokens'
import { PositionDetails } from '../_components/performance'
import { Chart } from '../_components/chart'
import { Change, TokenIcon } from '../_components/ui'
import { Screen, type ScreenProps } from '../_components/screen'
import { useChart } from '../_hooks/use-market'

export function TokenDetail({ token, nav, portfolio }: ScreenProps & { token: Token }) {
  const { prices, session, update } = portfolio
  const price = prices[token.mint]
  const saved = session.watchlist?.some((item) => item.mint === token.mint) ?? false
  const risks = riskNotes(token, price)
  useEffect(() => {
    update((current) => remember(current, token))
  }, [token, update])
  const unitPrice = price ? money(price.usd, true) : '—'
  // A token can still have a balance while its price or metadata is missing.
  const holdings = nav.real ? session.wallet?.holdings : session.holdings
  const amount = holdings?.[token.mint]
  const unknown =
    nav.real &&
    (!session.wallet || (!known[token.mint] && amount === undefined && session.wallet.omitted > 0))
  const chart = useChart(token.mint, nav.retry)

  async function copyMint() {
    try {
      await navigator.clipboard.writeText(token.mint)
      nav.notify('Mint copied')
    } catch {
      nav.notify('Unable to copy')
    }
  }

  const hero = (
    <>
      <div className="pair">
        <TokenIcon token={token} />
        <h2>{token.name}</h2>
        <button
          className="round watchStar"
          aria-label={saved ? 'Remove from watchlist' : 'Add to watchlist'}
          aria-pressed={saved}
          onClick={() => {
            update((current) => toggleWatch(current, token))
            nav.notify(saved ? 'Removed from watchlist' : 'Added to watchlist')
          }}
        >
          <Star fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <h1 className="unitPrice" data-precise={unitPrice.length > 12}>
        {unitPrice}
      </h1>
      {price?.change != null && (
        <div className="intro">
          <Change value={price.change} /> past 24 hours
        </div>
      )}
      {chart && chart.length > 1 ? (
        <Chart values={chart} label={token.symbol + ' price over the last day'} />
      ) : chart ? (
        <button className="nochart" onClick={nav.refresh}>
          Chart unavailable · Retry
        </button>
      ) : (
        <div className="nochart">Loading chart…</div>
      )}
    </>
  )

  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      {/* Watch mode has no trade actions. USDC is the funding token. */}
      {!nav.real && token.mint !== USD && (
        <div className="actions">
          <button className="primary" onClick={() => nav.open({ kind: 'buy', token })}>
            Practice buy
          </button>
          <button
            className="secondary"
            disabled={!amount}
            onClick={() => nav.open({ kind: 'sell', token })}
          >
            Practice sell
          </button>
        </div>
      )}
      {nav.real && <p className="note">Watch-only wallet · Real trading is off.</p>}
      <button
        className="compareLink"
        onClick={() => (nav.real ? nav.setReal(false) : nav.open({ kind: 'plan', token }))}
        disabled={!nav.real && token.mint === USD}
      >
        {nav.real ? (
          <>
            <Layers />
            Switch to practice
          </>
        ) : token.mint === USD ? (
          'USDC funds practice purchases'
        ) : (
          <>
            <CalendarPlus />
            Create a practice plan
          </>
        )}
        <ChevronRight />
      </button>
      <PositionDetails nav={nav} portfolio={portfolio} mint={token.mint} />
      <h2>Market details</h2>
      <div className="group">
        <div className="summary">
          Your {nav.real ? 'wallet' : 'practice'} holding
          <b>
            {nav.hidden ? '••••' : unknown ? '—' : quantity(amount ?? 0)} {token.symbol}
          </b>
        </div>
        <div className="summary">
          24h volume<b>{price?.volume != null ? money(price.volume) : '—'}</b>
        </div>
        <div className="summary">
          Liquidity<b>{price?.liquidity != null ? money(price.liquidity) : '—'}</b>
        </div>
        <div className="summary">
          Solana mint
          <button className="link" onClick={copyMint}>
            {short(token.mint)} <Copy />
          </button>
        </div>
      </div>
      {risks.length > 0 && (
        <div className="warn riskNotes">
          <strong>Things to check</strong>
          {risks.map((note) => (
            <div key={note}>{note}</div>
          ))}
        </div>
      )}
      <p className="note">
        {price ? price.source + ' · ' + time(price.time) : 'No price available'} · Charts show
        market prices. Practice fills use Jupiter quotes.
      </p>
    </Screen>
  )
}
