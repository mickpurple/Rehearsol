import { ChevronRight } from 'lucide-react'
import { date, money, percent, signedMoney, time } from '@/lib/format'
import { USD } from '@/lib/tokens'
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
  if (!row || !analysis || nav.real || nav.hidden) return null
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
        {analysis.origin !== 'budget' && (
          <div className="summary">
            Impact vs holding<b>{signedMoney(row.impact)}</b>
          </div>
        )}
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

export function HoldingComparison({ portfolio, nav }: ScreenProps) {
  const { analysis, tokens } = portfolio
  if (nav.hidden || !analysis) return null
  const { held, impact, start, origin, since, rows } = analysis
  const driver = rows
    .filter((r) => r.mint !== USD && Math.abs(r.impact ?? 0) >= 0.005)
    .sort((a, b) => Math.abs(b.impact!) - Math.abs(a.impact!))[0]
  return (
    <>
      <h2>What if you just held?</h2>
      {held === undefined || impact === undefined ? (
        <p className="note">Waiting for prices for the original holdings.</p>
      ) : (
        <div className="group">
          <div className="summary">
            Unchanged holdings<b>{money(held)}</b>
          </div>
          <div className="summary">
            Practice difference
            <b>
              {signedMoney(impact)} · {percent(impact, start)}
            </b>
          </div>
          {driver && (
            <button
              className="row driver"
              onClick={() => {
                nav.setReal(false)
                nav.select(tokens[driver.mint])
              }}
            >
              <TokenIcon token={tokens[driver.mint]} />
              <span>
                {driver.units > driver.openingUnits
                  ? 'Bought'
                  : driver.units < driver.openingUnits
                    ? 'Sold'
                    : 'Traded'}{' '}
                {tokens[driver.mint].symbol}
                <small>Largest token impact</small>
              </span>
              <b>{signedMoney(driver.impact)}</b>
              <ChevronRight />
            </button>
          )}
        </div>
      )}
      <p className="note">
        {origin === 'snapshot'
          ? 'Tracking starts at the first priced snapshot on ' +
            date(since) +
            ' at ' +
            time(since) +
            '.'
          : 'Uses your original copy at today’s prices.'}{' '}
        Later wallet activity is excluded. The difference is shown in dollars and as a share of your
        starting balance.
      </p>
    </>
  )
}
