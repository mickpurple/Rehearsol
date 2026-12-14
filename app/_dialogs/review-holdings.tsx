import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { money, number, quantity, short, time } from '@/lib/format'
import { valueOf } from '@/lib/portfolio'
import { known } from '@/lib/tokens'
import type { ScreenProps } from '../_components/screen'
import { TokenIcon } from '../_components/ui'

// Open the selected side without changing the portfolio that receives trades.
export function ReviewHoldings({ nav, portfolio, id }: ScreenProps & { id?: string }) {
  const { book, wallet, live, walletReady, prices, tokens, current } = portfolio
  const practice = book.portfolios.find((p) => p.id === id)
  const holdings = id ? practice?.holdings : wallet?.holdings
  if (nav.hidden) return <p>Show amounts to see holdings.</p>
  if (!holdings) return <p>These holdings are no longer available.</p>
  const { total, missing } = valueOf(holdings, prices)
  if (!live || missing || practice?.pendingUSD || (!id && !walletReady))
    return <p>Waiting for current balances and prices.</p>
  const rows = Object.entries(holdings)
    .map(([mint, units]) => ({
      mint,
      units,
      value: units * prices[mint].usd,
    }))
    .sort((a, b) => b.value - a.value)
  return (
    <>
      <div className="summary">
        <span>{practice?.name ?? 'My wallet'}</span>
        <b>{money(total)}</b>
      </div>
      {!id && wallet && (
        <p className="note">
          Wallet at {time(wallet.time)}. Deposits and withdrawals affect this balance.
          {wallet.omitted ? ' ' + wallet.omitted + ' assets omitted.' : ''}
        </p>
      )}
      <div className="group">
        {rows.map(({ mint, units, value }) => {
          const token = tokens[mint]
          return (
            <button className="row" key={mint} onClick={() => nav.select(token)}>
              <TokenIcon token={token} />
              <span>
                {token.symbol}
                {!known[mint] && <small className="mint">{short(mint)}</small>}
                <small>
                  {quantity(units)} {token.symbol}
                </small>
              </span>
              <span className="right">
                {money(value)}
                {total > 0 && <small>{number((value / total) * 100, 2)}%</small>}
              </span>
              <ChevronRight />
            </button>
          )
        })}
      </div>
      {!rows.length && <p>No supported holdings.</p>}
      {id === current.id && (
        <button className="link" onClick={() => nav.open({ kind: 'analysis' })}>
          Profit &amp; loss <ArrowUpRight />
        </button>
      )}
    </>
  )
}
