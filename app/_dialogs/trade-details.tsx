import { ArrowUpRight } from 'lucide-react'
import { date, money, number, percent, quantity, short, signedMoney, time } from '@/lib/format'
import { horizons, reasons } from '@/lib/journal'
import { tradeInsight } from '@/lib/insights'
import { MentorCard } from '../_components/mentor-card'
import { known, USD, type Token } from '@/lib/tokens'
import { compareTrade, type Trade } from '@/lib/trades'
import type { ScreenProps } from '../_components/screen'
import { TokenIcon } from '../_components/ui'

type Props = ScreenProps & { trade: Trade; token: Token }

export function TradeDetails({ nav, portfolio, trade, token }: Props) {
  const { prices, live, refreshing } = portfolio
  const { intent, entry } = trade
  // A checkpoint may arrive while the user has this sheet open.
  const checkpoints = portfolio.session.trades.find(
    (fill) =>
      fill.filledAt === trade.filledAt &&
      fill.time === trade.time &&
      fill.input === trade.input &&
      fill.output === trade.output,
  )?.checkpoints
  const recorded = horizons.filter(({ label }) => checkpoints?.[label])
  const buy = trade.input === USD
  const timestamp = trade.filledAt ?? trade.time
  const result = live ? compareTrade(trade, prices) : undefined
  const paid = number(trade.amount, 15) + ' ' + (buy ? 'USDC' : token.symbol)
  const got = number(trade.received, 15) + ' ' + (buy ? token.symbol : 'USDC')
  const fillPrice = buy ? trade.amount / trade.received : trade.received / trade.amount
  return (
    <>
      <div className="pair">
        <TokenIcon token={token} />
        <span>
          <strong>
            {buy ? 'Bought' : 'Sold'} {token.symbol}
          </strong>
          <small>
            {date(timestamp)} · {time(timestamp)}
          </small>
        </span>
        <small className="tag">Practice</small>
      </div>
      {!known[token.mint] && (
        <small>
          {token.name} · Mint {short(token.mint)}
        </small>
      )}
      {nav.hidden ? (
        <button className="secondary" onClick={nav.toggleHidden}>
          Show amounts
        </button>
      ) : (
        <>
          {result ? (
            <>
              <div className="resultHead">
                <strong>{signedMoney(result.difference)}</strong>
                <span className="tag">{percent(result.difference, result.kept)}</span>
              </div>
              <p className="note">Compared with keeping {paid}</p>
            </>
          ) : (
            <button className="warn" disabled={refreshing} onClick={nav.refresh}>
              {refreshing ? 'Updating prices…' : 'Both prices are needed to compare. Tap to retry.'}
            </button>
          )}
          <div className="group results">
            <div className="summary">
              <span>
                You received<small>{got}</small>
              </span>
              <b>{result ? money(result.received) : '—'}</b>
            </div>
            <div className="summary">
              <span>
                If you kept<small>{paid}</small>
              </span>
              <b>{result ? money(result.kept) : '—'}</b>
            </div>
          </div>
          {intent && (
            <div className="intentRecord">
              <small>Trade intent</small>
              {intent.reason && <strong>{reasons[intent.reason]}</strong>}
              {intent.note && <p>{intent.note}</p>}
            </div>
          )}
          {result && (
            <MentorCard
              insight={tradeInsight({ ...trade, checkpoints }, result.difference, token.symbol)}
            />
          )}
          <div className="summary">
            Trade price per {token.symbol}
            <b>{quantity(fillPrice)} USDC</b>
          </div>
          {result && (
            <div className="summary">
              Current price<b>{quantity(prices[token.mint].usd / prices[USD].usd)} USDC</b>
            </div>
          )}
          {entry && (
            <details className="entryFacts">
              <summary>At the time of your trade</summary>
              <div className="group results">
                {entry.realized !== undefined && (
                  <div className="summary">
                    Realized on sale<b>{signedMoney(entry.realized)}</b>
                  </div>
                )}
                <div className="summary">
                  Market price<b>{money(entry.tokenUsd, true)}</b>
                </div>
                {entry.before !== undefined && entry.after !== undefined && (
                  <div className="summary">
                    Portfolio share
                    <b>
                      {number(entry.before * 100, 1)}% → {number(entry.after * 100, 1)}%
                    </b>
                  </div>
                )}
                <div className="summary">
                  24h change<b>{entry.change == null ? '—' : number(entry.change, 2) + '%'}</b>
                </div>
                <div className="summary">
                  24h volume<b>{entry.volume == null ? '—' : money(entry.volume)}</b>
                </div>
                <div className="summary">
                  Liquidity<b>{entry.liquidity == null ? '—' : money(entry.liquidity)}</b>
                </div>
              </div>
              <p className="note">
                The app checks this trade after 1 hour, 24 hours and 7 days. Both prices must be
                observed within five minutes of each check. Shared prices can fill missed checks
                when you return.
              </p>
            </details>
          )}
          {recorded.length > 0 && (
            <>
              <div className="caption">
                <span>After trade</span>
                <span>vs holding</span>
              </div>
              <div className="group results">
                {recorded.map(({ label }) => {
                  const mark = checkpoints![label]!
                  return (
                    <div className="summary" key={label}>
                      <span>
                        {label}
                        <small>
                          {date(mark.time)} · {time(mark.time)}
                        </small>
                      </span>
                      <b>
                        {signedMoney(mark.difference)} · {percent(mark.difference, mark.kept)}
                      </b>
                    </div>
                  )
                })}
              </div>
            </>
          )}
          <p className="note">
            {result && <>Prices at {time(result.time)}. </>}This comparison ignores later trades.
            Check portfolio P&amp;L for your overall result.
          </p>
        </>
      )}
      {!nav.detail && (
        <button className="secondary wide" onClick={() => nav.select(token)}>
          View {token.symbol} <ArrowUpRight />
        </button>
      )}
    </>
  )
}
