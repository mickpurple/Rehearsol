import { useEffect } from 'react'
import { ChevronDown, ChevronRight, Copy, Star } from 'lucide-react'
import { remember, riskNotes, toggleWatch } from '@/lib/discovery'
import { money, quantity, short, time } from '@/lib/format'
import { known, USD, type Token } from '@/lib/tokens'
import { tradeMint } from '@/lib/trades'
import { TradeList } from '../_components/trade-list'
import { PositionDetails } from '../_components/performance'
import { TokenChart } from '../_components/chart'
import { Change, TokenIcon } from '../_components/ui'
import { Screen, type ScreenProps } from '../_components/screen'

export function TokenDetail({ token, nav, portfolio }: ScreenProps & { token: Token }) {
  const { prices, session, update } = portfolio
  const price = prices[token.mint]
  const trades = session.trades.filter((trade) => tradeMint(trade) === token.mint)
  const saved = session.watchlist?.some((item) => item.mint === token.mint) ?? false
  const risks = riskNotes(token, price)
  useEffect(() => {
    void update((current) => remember(current, token), 'background')
  }, [token, update])
  const unitPrice = price ? money(price.usd, true) : '—'
  // A token can still have a balance while its price or metadata is missing.
  const amount = session.holdings[token.mint] ?? 0
  const walletAmount = session.wallet?.holdings[token.mint]
  const unknown = !known[token.mint] && walletAmount === undefined && !!session.wallet?.omitted
  const multiple = portfolio.peers.length > 0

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
          onClick={async () => {
            const result = await update((current) => {
              const alreadySaved = current.watchlist?.some((t) => t.mint === token.mint) ?? false
              return alreadySaved === saved ? toggleWatch(current, token) : current
            })
            if (!result) return
            nav.notify(saved ? 'Removed from watchlist' : 'Added to watchlist')
          }}
        >
          <Star fill={saved ? 'currentColor' : 'none'} />
        </button>
      </div>
      <h1 className="unitPrice" data-precise={unitPrice.length > 12}>
        {unitPrice}
      </h1>
      {price?.change != null ? (
        <div className="intro">
          <Change value={price.change} /> past 24 hours
        </div>
      ) : (
        <div className="intro">
          {price ? (
            '24h change unavailable'
          ) : portfolio.refreshing ? (
            'Checking price…'
          ) : portfolio.live ? (
            <button className="link" onClick={nav.refresh}>
              Price unavailable · Retry
            </button>
          ) : (
            'Price unavailable'
          )}
        </div>
      )}
      <TokenChart key={token.mint} mint={token.mint} symbol={token.symbol} retry={nav.retry} />
    </>
  )

  // Only practice holdings can fund a sale, even when opened from the wallet.
  const actions =
    token.mint !== USD ? (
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
    ) : (
      <p className="note">USDC funds practice purchases</p>
    )

  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero} actions={actions}>
      {(multiple || session.wallet) && (
        <div className="group tokenBalances">
          <div className="summary">
            {multiple ? (
              <button
                className="link"
                aria-haspopup="dialog"
                onClick={() => nav.open({ kind: 'choose' })}
              >
                <span>{portfolio.current.name}</span> <ChevronDown />
              </button>
            ) : (
              'Practice'
            )}
            <b>
              {nav.hidden ? '••••' : quantity(amount)} {token.symbol}
            </b>
          </div>
          {session.wallet && (
            <div className="summary">
              Watch only
              <b>
                {nav.hidden ? '••••' : unknown ? '—' : quantity(walletAmount ?? 0)} {token.symbol}
              </b>
            </div>
          )}
        </div>
      )}
      <PositionDetails nav={nav} portfolio={portfolio} mint={token.mint} />
      {trades.length > 0 && (
        <>
          <div className="heading">
            <h2>Recent trades</h2>
            <button className="link" onClick={nav.showHistory}>
              All trades <ChevronRight />
            </button>
          </div>
          <TradeList nav={nav} portfolio={portfolio} trades={trades.slice(0, 3)} />
        </>
      )}
      <h2>Market details</h2>
      <div className="group">
        {!multiple && !session.wallet && (
          <div className="summary">
            Your practice holding
            <b>
              {nav.hidden ? '••••' : quantity(amount)} {token.symbol}
            </b>
          </div>
        )}
        <div className="summary">
          24h volume<b>{price?.volume != null ? money(price.volume) : '—'}</b>
        </div>
        <div className="summary">
          Liquidity
          <b>{price?.liquidity != null ? money(price.liquidity) : '—'}</b>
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
