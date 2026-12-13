import { useState } from 'react'
import { ChevronRight, EyeOff, History, Wallet, X } from 'lucide-react'
import { date, money, number, time } from '@/lib/format'
import { fresh, watchWallet } from '@/lib/session'
import { USD } from '@/lib/tokens'
import type { ScreenProps } from '../_components/screen'
import type { Portfolio } from '../_hooks/use-portfolio'

export function Settings({ nav, portfolio }: ScreenProps) {
  function disconnect() {
    // Removing a watch address keeps any independent practice copy.
    portfolio.update((session) => watchWallet(session, undefined))
    nav.go('Home', false)
  }

  return (
    <>
      <button className="row" onClick={() => nav.open({ kind: 'balance' })}>
        Reset practice balance <ChevronRight />
      </button>
      <button className="row" onClick={() => nav.open({ kind: 'wallet' })}>
        {portfolio.wallet ? 'Change wallet' : 'Watch a wallet'} <Wallet />
      </button>
      {portfolio.wallet && (
        <button className="row" onClick={disconnect}>
          Remove watched wallet <X />
        </button>
      )}
      <button className="row" onClick={() => nav.open({ kind: 'history' })}>
        Practice history <History />
      </button>
      <button className="row" onClick={nav.toggleHidden}>
        {nav.hidden ? 'Show' : 'Hide'} amounts <EyeOff />
      </button>
      <p className="note">
        This browser saves your practice activity and watch address. The app server and Solana RPC
        receive the public address to read balances. Hiding amounts masks overview balances only.
      </p>
    </>
  )
}

export function PracticeBalance({ nav, portfolio }: ScreenProps) {
  const [entry, setEntry] = useState(String(portfolio.session.start))
  const amount = Number(entry)

  function reset() {
    // The watched wallet is separate from the practice budget.
    portfolio.update((current) => ({ ...fresh(amount), wallet: current.wallet }))
    nav.go('Home', false)
  }

  return (
    <>
      <label className="field">
        Starting balance in USD
        <span>
          <input
            aria-label="Starting balance"
            type="number"
            min="1"
            max="10000000"
            value={entry}
            onChange={(event) => setEntry(event.target.value)}
          />{' '}
          USD
        </span>
      </label>
      <div className="chips">
        {[100, 500, 1000, 5000].map((value) => (
          <button key={value} onClick={() => setEntry(String(value))}>
            {money(value).split('.')[0]}
          </button>
        ))}
      </div>
      <p className="note">
        Choose $1 to $10 million. Your dollars convert to virtual USDC at the current rate. This
        resets your practice positions, trades, plans and comparison on this device.
      </p>
      <button className="primary wide" disabled={!(amount >= 1 && amount <= 1e7)} onClick={reset}>
        {portfolio.touched ? 'Reset practice portfolio' : 'Set balance'}
      </button>
    </>
  )
}

export function PracticeHistory({ portfolio }: { portfolio: Portfolio }) {
  const { session, tokens } = portfolio
  if (!session.trades.length) return <p>No practice trades yet.</p>
  return session.trades.map((quote) => {
    const buy = quote.input === USD
    const token = tokens[buy ? quote.output : quote.input]
    return (
      <div className="summary" key={quote.time}>
        <span>
          {buy ? 'Bought' : 'Sold'} {token.symbol}
          <small>
            {date(quote.time)} · {time(quote.time)}
          </small>
        </span>
        <b>{number(buy ? quote.amount : quote.received)} USDC</b>
      </div>
    )
  })
}
