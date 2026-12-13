import type { ReactNode } from 'react'
import {
  ArrowLeft,
  CalendarDays,
  Compass,
  House,
  ChevronDown,
  History,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { time } from '@/lib/format'
import { SOL } from '@/lib/tokens'
import { Credit } from './token-list'
import { Brand, Rings } from './ui'
import { tabs, type Navigation } from '../_hooks/use-navigation'
import type { Portfolio } from '../_hooks/use-portfolio'

export type ScreenProps = { nav: Navigation; portfolio: Portfolio }

// Each screen provides its own hero and body. The surrounding controls stay consistent.
export function Screen({
  nav,
  portfolio,
  hero,
  children,
}: ScreenProps & { hero: ReactNode; children: ReactNode }) {
  const { prices, live, offline, refreshing, storageError } = portfolio
  const sol = prices[SOL]
  return (
    <>
      <div className="hero">
        <header>
          {nav.detail ? (
            <>
              <button className="round" aria-label="Back" onClick={nav.back}>
                <ArrowLeft />
              </button>
              <strong>{nav.detail.symbol}</strong>
            </>
          ) : (
            <Brand />
          )}
          {!nav.detail && (
            <button
              className="round history"
              aria-label="Practice history"
              onClick={() => nav.open({ kind: 'history' })}
            >
              <History />
            </button>
          )}
          <button
            className="round"
            aria-label="Settings"
            onClick={() => nav.open({ kind: 'settings' })}
          >
            <Settings />
          </button>
        </header>
        {hero}
      </div>
      <section className="body">
        {storageError && (
          <p role="alert" className="warn">
            Browser storage unavailable. Changes might not persist.
          </p>
        )}
        {(offline || (!live && Object.keys(prices).length > 0)) && (
          <button className="warn" onClick={nav.refresh}>
            Prices unavailable or stale. Tap to retry.
          </button>
        )}
        {(nav.real || nav.tab === 'Compare') && <WalletWarning portfolio={portfolio} nav={nav} />}
        {children}
      </section>
      <footer>
        <Credit />
        <button
          className="sync"
          aria-label="Refresh prices"
          onClick={nav.refresh}
          disabled={refreshing}
        >
          <RefreshCw className={refreshing ? 'spin' : ''} />
          {refreshing ? 'Updating…' : sol ? 'SOL price · ' + time(sol.time) : 'Refresh prices'}
        </button>
      </footer>
    </>
  )
}

export function WalletWarning({ portfolio, nav }: ScreenProps) {
  if (portfolio.walletStatus === 'refreshing')
    return (
      <p role="status" className="note">
        Checking wallet balances…
      </p>
    )
  const failed = portfolio.walletStatus === 'failed'
  if (!failed && !portfolio.incomplete) return null
  return (
    <button className="warn" onClick={nav.refresh}>
      {failed
        ? 'Wallet refresh failed. Balances may be out of date.'
        : 'Some token details are missing. Wallet comparison is paused.'}{' '}
      Tap to retry.
    </button>
  )
}

export function Modes({ nav, hasWallet }: { nav: Navigation; hasWallet: boolean }) {
  // A native selector keeps the compact mode switch keyboard and touch accessible.
  return (
    <label className="mode">
      {nav.real ? 'Watch only' : nav.tab === 'Home' ? 'Practice balance' : 'Practice'}
      <ChevronDown />
      <select
        aria-label="Portfolio mode"
        value={nav.real ? 'wallet' : 'practice'}
        onChange={(event) => {
          const watch = event.target.value === 'wallet'
          nav.setReal(watch)
          if (watch && !hasWallet) nav.open({ kind: 'wallet' })
        }}
      >
        <option value="practice">Practice</option>
        <option value="wallet">Watch only</option>
      </select>
    </label>
  )
}

export function NoWallet({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="empty">
      <Rings />
      <h2>Follow your wallet</h2>
      <p>
        See your Solana holdings and make an independent practice copy. No signature or transfer
        needed.
      </p>
      <button className="primary wide" onClick={onAdd}>
        Add a watch-only wallet
      </button>
    </div>
  )
}

const icons = {
  Home: House,
  Explore: Compass,
  Plans: CalendarDays,
  Compare: Rings,
}

export function NavigationBar({ nav }: { nav: Navigation }) {
  return (
    <nav aria-label="Main">
      {tabs.map((name) => {
        const Icon = icons[name]
        return (
          <button
            key={name}
            aria-current={nav.tab === name ? 'page' : undefined}
            onClick={() => nav.go(name)}
          >
            <Icon />
            {name}
          </button>
        )
      })}
    </nav>
  )
}
