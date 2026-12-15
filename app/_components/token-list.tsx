import { ChevronDown, Search, Star } from 'lucide-react'
import { sortTokens, type Sort } from '@/lib/discovery'
import type { Session } from '@/lib/session'
import { balance, money, number, short, signedMoney } from '@/lib/format'
import { core, known, SOL, USD, type Price, type Prices, type Token } from '@/lib/tokens'
import type { useDiscovery } from '../_hooks/use-discovery'
import { Sparkline } from './chart'
import { TokenIcon } from './ui'

// A holding shows its total value. A market row shows a unit price and daily change.
export function PriceRow({
  token,
  price,
  quantity,
  hidden = false,
  refreshing,
  retry,
  saved,
  metric,
  profit,
  onSelect,
}: {
  token: Token
  price?: Price
  quantity?: number
  hidden?: boolean
  refreshing: boolean
  retry?: number
  saved?: boolean
  metric?: Sort
  profit?: number
  onSelect: (token: Token) => void
}) {
  const change = price?.change
  const amount = !price
    ? '—'
    : quantity == null
      ? money(price.usd, true)
      : balance(price.usd * quantity, hidden)
  // Keep the mint and full price legible for long-tail tokens.
  const wide = amount.length > 10
  return (
    <button
      className="row"
      data-market={quantity == null}
      data-wide={wide}
      onClick={() => onSelect(token)}
    >
      <TokenIcon token={token} />
      <span>
        <strong>{token.name}</strong>
        {saved && <Star className="savedMark" aria-label="On watchlist" />}
        <small>
          {quantity != null && !hidden ? number(quantity, quantity >= 1 ? 4 : 9) + ' ' : ''}
          {token.symbol}
          {!known[token.mint] && <span className="mint">{short(token.mint)}</span>}
        </small>
      </span>
      {!wide && (price || token.mint === SOL) && retry !== undefined && (
        <Sparkline mint={token.mint} retry={retry} />
      )}
      <span className="right">
        {price ? <b>{amount}</b> : <small>{refreshing ? 'Updating…' : 'No price'}</small>}
        {!hidden && profit !== undefined && <small>{signedMoney(profit)} P&amp;L</small>}
        {metric === 'volume' || metric === 'liquidity' ? (
          <small>{price?.[metric] != null ? money(price[metric]) : '—'}</small>
        ) : (
          quantity == null &&
          change != null && (
            <small title="Price change over the past 24 hours">
              {change >= 0 ? '+' : ''}
              {change.toFixed(2)}%
            </small>
          )
        )}
      </span>
    </button>
  )
}

export function Discovery({
  discovery,
  prices,
  session,
  picking = false,
  refreshing,
  retry,
  onSelect,
}: {
  discovery: ReturnType<typeof useDiscovery>
  prices: Prices
  session: Session
  picking?: boolean
  refreshing: boolean
  retry?: number
  onSelect: (token: Token) => void
}) {
  const { query, category, message, loading, retrySearch, results, search, sort, setSort } =
    discovery
  const term = query.toLowerCase().trim()
  const saved = session.watchlist ?? []
  const local = (category === 'watchlist' ? saved : core).filter(
    (token) =>
      (category === 'popular' || category === 'watchlist') &&
      [token.name, token.symbol, token.mint].some((text) => text.toLowerCase().includes(term)),
  )
  // Merge local and remote matches by mint. USDC only funds trades.
  const byMint = new Map([...local, ...results].map((token) => [token.mint, token]))
  if (picking) byMint.delete(USD)
  const recent =
    !picking && !term && category === 'popular'
      ? (session.recent ?? []).filter((item) => !byMint.has(item.mint))
      : []
  const labels = {
    default: 'Price · 24h',
    gains: '24h · High first',
    losses: '24h · Low first',
    volume: '24h volume',
    liquidity: 'Liquidity',
  }
  function row(token: Token) {
    return (
      <PriceRow
        key={token.mint}
        token={token}
        price={prices[token.mint]}
        refreshing={refreshing}
        saved={category !== 'watchlist' && saved.some((item) => item.mint === token.mint)}
        metric={sort}
        retry={term ? undefined : retry}
        onSelect={onSelect}
      />
    )
  }

  return (
    <>
      <div className="filters">
        <label className="search">
          <Search />
          <input
            placeholder={
              category === 'watchlist' ? 'Search watchlist' : 'Search name, symbol or mint'
            }
            aria-label="Search tokens"
            maxLength={64}
            value={query}
            onChange={(event) =>
              search(event.target.value, category === 'watchlist' ? 'watchlist' : 'popular')
            }
          />
        </label>
        <div className="chips segmented">
          <button aria-pressed={category === 'popular'} onClick={() => search('')}>
            Popular
          </button>
          <button aria-pressed={category === 'trending'} onClick={() => search('', 'trending')}>
            Trending
          </button>
          <button aria-pressed={category === 'new'} onClick={() => search('', 'new')}>
            New
          </button>
          <button aria-pressed={category === 'watchlist'} onClick={() => search('', 'watchlist')}>
            Watchlist
          </button>
        </div>
      </div>
      {category === 'watchlist' && !term && !byMint.size ? (
        <div className="empty">
          <Star />
          <h2>{picking ? 'No tradeable favourites yet' : 'Your watchlist'}</h2>
          <p>Open a token in Explore and tap the star to save it here.</p>
          <button className="link" onClick={() => search('')}>
            Browse popular tokens
          </button>
        </div>
      ) : (
        <>
          <div className="caption">
            <span>{term ? 'Results' : category === 'new' ? 'New pools' : 'Token'}</span>
            <label className="mode sort">
              {labels[sort]} <ChevronDown />
              <select
                aria-label="Sort tokens"
                value={sort}
                onChange={(event) => setSort(event.target.value as Sort)}
              >
                {Object.entries(labels).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="group markets">
            {sortTokens([...byMint.values()], prices, sort).map(row)}
          </div>
          {loading ? (
            <div role="status" className="note">
              Searching Solana…
              {!byMint.size && (
                <div className="group searchSkeleton" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>
          ) : message ? (
            <div role="alert" className="warn searchFailure">
              {message}
              <button className="link" onClick={retrySearch}>
                Retry search
              </button>
            </div>
          ) : !byMint.size ? (
            <p role="status" className="note">
              {term.length === 1 && category !== 'watchlist'
                ? 'Enter at least two characters to search Solana.'
                : category === 'watchlist'
                  ? 'No matches in your watchlist.'
                  : category === 'new'
                    ? 'No new pools available.'
                    : 'No matches. Try a full Solana mint address.'}
            </p>
          ) : null}
          {!!recent.length && (
            <>
              <h2>Recently viewed</h2>
              <div className="group markets">{recent.map(row)}</div>
            </>
          )}
        </>
      )}
      {picking && <Credit />}
    </>
  )
}

export function Credit() {
  return (
    <small className="credit" title="Market data from CoinGecko, GeckoTerminal and Jupiter">
      Data by{' '}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
        CoinGecko
      </a>
    </small>
  )
}
