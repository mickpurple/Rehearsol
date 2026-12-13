import { Search } from 'lucide-react'
import { balance, money, number, short } from '@/lib/format'
import { core, known, USD, type Price, type Prices, type Token } from '@/lib/tokens'
import type { useDiscovery } from '../_hooks/use-discovery'
import { TokenIcon } from './ui'

// A holding shows its total value. A market row shows a unit price and daily change.
export function PriceRow({
  token,
  price,
  quantity,
  hidden = false,
  onSelect,
}: {
  token: Token
  price?: Price
  quantity?: number
  hidden?: boolean
  onSelect: (token: Token) => void
}) {
  const change = price?.change
  return (
    <button className="row" onClick={() => onSelect(token)}>
      <TokenIcon token={token} />
      <span>
        <strong>{token.name}</strong>
        <small>
          {quantity != null && !hidden ? number(quantity, quantity >= 1 ? 4 : 9) + ' ' : ''}
          {token.symbol}
          {!known[token.mint] && ' · ' + short(token.mint)}
        </small>
      </span>
      <span className="right">
        <b>
          {price
            ? quantity != null
              ? balance(price.usd * quantity, hidden)
              : money(price.usd, true)
            : '—'}
        </b>
        {quantity == null && change != null && (
          <small className={change < 0 ? 'down' : 'up'}>
            {change >= 0 ? '+' : ''}
            {change.toFixed(2)}%
          </small>
        )}
      </span>
    </button>
  )
}

export function Discovery({
  discovery,
  prices,
  picking = false,
  onSelect,
}: {
  discovery: ReturnType<typeof useDiscovery>
  prices: Prices
  picking?: boolean
  onSelect: (token: Token) => void
}) {
  const { query, trending, message, results, search } = discovery
  const term = query.toLowerCase().trim()
  const local = core.filter(
    (token) =>
      !trending &&
      [token.name, token.symbol, token.mint].some((text) => text.toLowerCase().includes(term)),
  )
  // Merge local and remote matches by mint. USDC only funds trades.
  const byMint = new Map([...local, ...results].map((token) => [token.mint, token]))
  if (picking) byMint.delete(USD)

  return (
    <>
      <label className="search">
        <Search />
        <input
          placeholder="Search name, symbol or mint"
          aria-label="Search tokens"
          maxLength={64}
          value={query}
          onChange={(event) => search(event.target.value)}
        />
      </label>
      <div className="chips">
        <button aria-pressed={!trending} onClick={() => search('')}>
          Popular
        </button>
        <button aria-pressed={trending} onClick={() => search('', true)}>
          Trending
        </button>
      </div>
      <div className="caption">
        <span>Solana tokens</span>
        <span>Price · 24h</span>
      </div>
      {[...byMint.values()].map((token) => (
        <PriceRow key={token.mint} token={token} price={prices[token.mint]} onSelect={onSelect} />
      ))}
      {message || !byMint.size ? (
        <p role="status" className="note">
          {message || 'No matches. Try a full Solana mint address.'}
        </p>
      ) : null}
      <Credit />
    </>
  )
}

export function Credit() {
  return (
    <small className="credit">
      Data by{' '}
      <a href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
        CoinGecko API
      </a>{' '}
      · GeckoTerminal · Jupiter
    </small>
  )
}
