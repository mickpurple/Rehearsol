import { ChevronRight } from 'lucide-react'
import { date, money, percent, quantity, short, signedMoney, time } from '@/lib/format'
import { known } from '@/lib/tokens'
import type { ScreenProps } from './screen'
import { Change, TokenIcon } from './ui'

export function Performance({ nav, portfolio }: ScreenProps) {
  const { analysis, tokens, practice } = portfolio
  if (nav.hidden) return <p>Show amounts to see your practice results.</p>
  if (!analysis) return <p>Waiting for prices to start tracking profit and loss.</p>
  const { profit, realized, open, start, since, origin } = analysis
  const rows = [...analysis.rows].sort((a, b) => Math.abs(b.profit ?? 0) - Math.abs(a.profit ?? 0))
  return (
    <>
      <div className="resultHead">
        <strong>{signedMoney(profit)}</strong>
        {profit !== undefined && start > 0 && <Change value={(100 * profit) / start} />}
      </div>
      <p className="note">
        Since {date(since)} at {time(since)} · Started at {money(start)}
      </p>
      <div className="group results">
        <div className="summary">
          <span>
            Realized<small>From completed sales</small>
          </span>
          <b>{signedMoney(realized)}</b>
        </div>
        <div className="summary">
          <span>
            Unrealized<small>On current holdings</small>
          </span>
          <b>{signedMoney(open)}</b>
        </div>
      </div>
      {profit === undefined && (
        <p className="note">Waiting for all holding prices to calculate the total.</p>
      )}
      <div className="caption">
        <span>Token · portfolio share</span>
        <span>Total P&amp;L</span>
      </div>
      <div className="group">
        {rows.map((row) => {
          const token = tokens[row.mint]
          const weight =
            row.value === undefined || practice.missing || !practice.total
              ? '—'
              : percent(row.value, practice.total).replace('+', '')
          return (
            <button key={row.mint} className="row" onClick={() => nav.select(token)}>
              <TokenIcon token={token} />
              <span>
                {token.symbol}
                <small>{row.units ? weight : 'Closed'}</small>
              </span>
              <b>{signedMoney(row.profit)}</b>
              <ChevronRight aria-hidden />
            </button>
          )
        })}
      </div>
      <p className="note">
        {origin === 'snapshot' &&
          'Earlier entry prices were unavailable. Tracking starts from this snapshot. '}
        {origin === 'copy' && 'Copied holdings start at their value when you copied the wallet. '}
        Practice results use average cost in USD and include changes in the USDC price.
      </p>
    </>
  )
}

export function PositionDetails({ nav, portfolio, mint }: ScreenProps & { mint: string }) {
  const { analysis } = portfolio
  const row = analysis?.rows.find((item) => item.mint === mint)
  if (!row || !analysis || nav.hidden) return null
  return (
    <>
      <div className="heading">
        <h2>Practice P&amp;L</h2>
        <button className="link" onClick={() => nav.open({ kind: 'analysis' })}>
          All positions <ChevronRight />
        </button>
      </div>
      <div className="group">
        {row.average !== undefined && (
          <>
            <div className="summary">
              Average cost<b>{money(row.average, true)}</b>
            </div>
            <div className="summary">
              Cost of holdings<b>{money(row.cost)}</b>
            </div>
            <div className="summary">
              Unrealized
              <b>
                {signedMoney(row.open)} {row.open !== undefined && percent(row.open, row.cost)}
              </b>
            </div>
          </>
        )}
        <div className="summary">
          Realized<b>{signedMoney(row.realized)}</b>
        </div>
        <div className="summary">
          Total P&amp;L<b>{signedMoney(row.profit)}</b>
        </div>
        <div className="summary">
          Impact vs holding<b>{signedMoney(portfolio.live ? row.impact : undefined)}</b>
        </div>
      </div>
      {analysis.origin !== 'budget' && (
        <p className="note">
          Based on {analysis.origin === 'copy' ? 'copy' : 'snapshot'} prices from{' '}
          {date(analysis.since)} at {time(analysis.since)}.
        </p>
      )}
    </>
  )
}

export function StartingHoldings({ nav, portfolio }: ScreenProps) {
  const { analysis, tokens, live } = portfolio
  if (nav.hidden) return <p>Show amounts to see your starting holdings.</p>
  if (!analysis) return <p>Waiting for starting prices.</p>
  const { held, rows, since, start } = analysis
  return (
    <>
      <div className="resultHead">
        <strong>{live && held !== undefined ? money(held) : '—'}</strong>
      </div>
      <p className="note">
        Your original {money(start)} at today’s prices, keeping the quantities from {date(since)} at{' '}
        {time(since)}.
      </p>
      <div className="caption">
        <span>Starting holdings</span>
        <span>Value today</span>
      </div>
      <div className="group">
        {rows
          .filter((row) => row.openingUnits > 0)
          .map((row) => {
            const token = tokens[row.mint]
            return (
              <button key={row.mint} className="row" onClick={() => nav.select(token)}>
                <TokenIcon token={token} />
                <span>
                  {token.symbol}
                  {!known[row.mint] && <small className="mint">{short(row.mint)}</small>}
                  <small>{quantity(row.openingUnits)}</small>
                </span>
                <b>{live && row.held !== undefined ? money(row.held) : '—'}</b>
                <ChevronRight />
              </button>
            )
          })}
      </div>
    </>
  )
}
