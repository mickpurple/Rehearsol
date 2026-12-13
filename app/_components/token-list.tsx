import { Search } from 'lucide-react'
import { balance, money, number, short } from '@/lib/format'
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
  retry,
  onSelect,
}: {
  token: Token
  price?: Price
  quantity?: number
  hidden?: boolean
  retry?: number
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
        <b>{amount}</b>
        {quantity == null && change != null && (
          <small title="Price change over the past 24 hours">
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
  retry,
  onSelect,
}: {
  discovery: ReturnType<typeof useDiscovery>
  prices: Prices
  picking?: boolean
  retry?: number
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
      <div className="chips segmented">
        <button aria-pressed={!trending} onClick={() => search('')}>
          Popular
        </button>
        <button aria-pressed={trending} onClick={() => search('', true)}>
          Trending
        </button>
      </div>
      <div className="caption">
        <span>Token</span>
        <span>Price · 24h</span>
      </div>
      <div className="group markets">
        {[...byMint.values()].map((token) => (
          <PriceRow
            key={token.mint}
            token={token}
            price={prices[token.mint]}
            retry={term ? undefined : retry}
            onSelect={onSelect}
          />
        ))}
      </div>
      {message || !byMint.size ? (
        <p role="status" className="note">
          {message || 'No matches. Try a full Solana mint address.'}
        </p>
      ) : null}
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
