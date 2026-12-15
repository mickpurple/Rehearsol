import type { ReactNode } from 'react'
import {
  ArrowLeft,
  Eye,
  EyeOff,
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
import { Brand, Rings, Spark } from './ui'
import { tabs, type Navigation } from '../_hooks/use-navigation'
import type { Portfolio } from '../_hooks/use-portfolio'

export type ScreenProps = { nav: Navigation; portfolio: Portfolio }

export function AppHeader({ nav }: { nav: Navigation }) {
  return (
    <header className="appHeader">
      {nav.detail ? (
        <div className="backLink">
          <button className="round" aria-label="Back" onClick={nav.back}>
            <ArrowLeft />
          </button>
          <strong>{nav.detail.symbol}</strong>
        </div>
      ) : (
        <Brand />
      )}
      <NavigationBar nav={nav} />
      <div className="headerTools">
        {!nav.detail && (
          <button className="round" aria-label="Practice history" onClick={nav.showHistory}>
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
      </div>
    </header>
  )
}

// Each screen provides its own hero and body. The surrounding controls stay consistent.
export function Screen({
  nav,
  portfolio,
  hero,
  actions,
  layout = 'split',
  children,
}: ScreenProps & {
  hero: ReactNode
  actions?: ReactNode
  layout?: 'split' | 'list' | 'compact'
  children: ReactNode
}) {
  const { prices, live, offline, refreshing, storageError } = portfolio
  const sol = prices[SOL]
  return (
    <>
      <div className="screen" data-layout={layout}>
        <div className="overview">
          <div className="hero">{hero}</div>
          <div className="body">
            {storageError && (
              <p role="alert" className="warn">
                {storageError}
              </p>
            )}
            {!nav.modal && portfolio.saveError && (
              <p role="alert" className="warn">
                {portfolio.saveError}
              </p>
            )}
            {!live && refreshing && (
              <p role="status" className="note">
                Updating prices…
              </p>
            )}
            {!refreshing && (offline || !live) && (
              <button className="warn" onClick={nav.refresh}>
                Prices unavailable or stale. Tap to retry.
              </button>
            )}
            {(nav.real || (nav.detail && portfolio.wallet)) && (
              <WalletWarning portfolio={portfolio} nav={nav} />
            )}
            {actions}
          </div>
        </div>
        <section className="body">{children}</section>
      </div>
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

export function Privacy({ nav }: Pick<ScreenProps, 'nav'>) {
  return (
    <button
      className="privacy"
      aria-label={nav.hidden ? 'Show amounts' : 'Hide amounts'}
      onClick={nav.toggleHidden}
    >
      {nav.hidden ? <EyeOff /> : <Eye />}
    </button>
  )
}

export function Modes({ nav, portfolio }: ScreenProps) {
  const { current, peers } = portfolio
  const label =
    peers.length || current.name !== 'Main portfolio' ? current.name : 'Practice balance'
  return (
    <button className="mode" aria-haspopup="dialog" onClick={() => nav.open({ kind: 'switcher' })}>
      <span>{nav.real ? 'Watch only' : label}</span>
      <ChevronDown />
    </button>
  )
}

export function NoWallet({ onAdd }: { onAdd: () => void }) {
  return (
    <div className="empty">
      <Spark />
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
  Review: Rings,
}

function NavigationBar({ nav }: { nav: Navigation }) {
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
