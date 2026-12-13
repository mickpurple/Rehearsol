import type { ReactNode } from 'react'
import {
  ArrowLeft,
  CalendarPlus,
  Compass,
  House,
  Layers,
  RefreshCw,
  Settings,
  Wallet,
} from 'lucide-react'
import { time } from '@/lib/format'
import { SOL } from '@/lib/tokens'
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
  const { prices, live, offline, refreshing, storageError, walletError } = portfolio
  const sol = prices[SOL]
  const showWalletError = walletError && (nav.real || nav.tab === 'Compare')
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
        {showWalletError && <WalletWarning retry={nav.refresh} />}
        {children}
        <button className="sync" onClick={nav.refresh} disabled={refreshing}>
          <RefreshCw className={refreshing ? 'spin' : ''} />
          {refreshing ? 'Updating…' : sol ? 'SOL price · ' + time(sol.time) : 'Refresh prices'}
        </button>
      </section>
    </>
  )
}

export function WalletWarning({ retry }: { retry: () => void }) {
  return (
    <button className="warn" onClick={retry}>
      Wallet refresh failed. Showing the last snapshot. Tap to retry.
    </button>
  )
}

export function Modes({ nav, hasWallet }: { nav: Navigation; hasWallet: boolean }) {
  return (
    <div className="modes">
      <button aria-pressed={!nav.real} onClick={() => nav.setReal(false)}>
        <Layers /> Practice
      </button>
      <button
        aria-pressed={nav.real}
        onClick={() => {
          nav.setReal(true)
          if (!hasWallet) nav.open({ kind: 'wallet' })
        }}
      >
        <Wallet /> Real money
      </button>
    </div>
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
  Plans: CalendarPlus,
  Compare: () => <span className="two" />,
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
