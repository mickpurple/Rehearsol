import { date, percent, short, signedMoney, time } from '@/lib/format'
import { known, USD } from '@/lib/tokens'
import { compareTrade, tradeMint, type Trade } from '@/lib/trades'
import type { ScreenProps } from './screen'
import { TokenIcon } from './ui'

export function TradeList({ nav, portfolio, trades }: ScreenProps & { trades: Trade[] }) {
  return (
    <div className="group">
      {trades.map((trade, index) => {
        const token = portfolio.tokens[tradeMint(trade)]
        const timestamp = trade.filledAt ?? trade.time
        const result = portfolio.live ? compareTrade(trade, portfolio.prices) : undefined
        return (
          <button
            key={timestamp + '-' + index}
            className="row"
            onClick={() => nav.open({ kind: 'trade', trade, token })}
          >
            <TokenIcon token={token} />
            <span>
              {trade.input === USD ? 'Bought' : 'Sold'} {token.symbol}
              {!known[token.mint] && <small className="mint">{short(token.mint)}</small>}
              <small>
                {date(timestamp)} · {time(timestamp)}
              </small>
            </span>
            <span className="right">
              {nav.hidden ? (
                '••••'
              ) : result ? (
                <>
                  {signedMoney(result.difference)}
                  <small>
                    {nav.tradePage !== undefined && !nav.detail
                      ? percent(result.difference, result.kept)
                      : 'vs holding'}
                  </small>
                </>
              ) : (
                <small>{portfolio.refreshing ? 'Updating…' : 'Price unavailable'}</small>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
