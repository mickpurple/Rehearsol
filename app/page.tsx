'use client'

import { useEffect } from 'react'
import { USD } from '@/lib/tokens'
import { AppHeader, type ScreenProps } from './_components/screen'
import { Dialogs } from './_dialogs/dialogs'
import { useNavigation } from './_hooks/use-navigation'
import { usePortfolio } from './_hooks/use-portfolio'
import { Review } from './_screens/review'
import { Explore } from './_screens/explore'
import { Welcome } from './_screens/welcome'
import { Home } from './_screens/home'
import { TokenDetail } from './_screens/token-detail'
import { Brand } from './_components/ui'

const screens = { Home, Explore, Review }

export default function Page() {
  const nav = useNavigation()
  const { notice } = nav
  const selected = nav.modal && 'token' in nav.modal ? nav.modal.token : nav.detail
  const portfolio = usePortfolio(selected, nav.discovery, nav.retry, nav.tradePage)

  const { dismissError } = portfolio
  useEffect(() => dismissError(), [nav.modal, dismissError])

  // Wait for the saved session before showing any balances.
  if (!portfolio.ready)
    return (
      <main className="loading">
        {portfolio.storageError ? (
          <>
            <p role="alert" className="warn">
              {portfolio.storageError}
            </p>
            <button className="secondary" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <Brand />
        )}
      </main>
    )

  if (portfolio.firstVisit) return <Welcome nav={nav} portfolio={portfolio} />

  return (
    <main
      className={
        nav.tab === 'Review' && !nav.detail ? 'dual' : nav.real && !nav.detail ? 'real' : ''
      }
    >
      <AppHeader nav={nav} />
      <ActiveScreen nav={nav} portfolio={portfolio} />
      {nav.modal && <Dialogs nav={nav} portfolio={portfolio} modal={nav.modal} />}
      {notice && (
        <div role="status" className="toast">
          {typeof notice === 'string' ? (
            notice
          ) : (
            <>
              <span>Practice {notice.trade.input === USD ? 'buy' : 'sale'} complete</span>
              <button onClick={() => nav.go('Review')}>Review</button>
              <button
                onClick={() => {
                  nav.notify('')
                  nav.open(notice)
                }}
              >
                View trade
              </button>
            </>
          )}
        </div>
      )}
    </main>
  )
}

function ActiveScreen({ nav, portfolio }: ScreenProps) {
  // A detail view keeps the current tab and search available for Back.
  if (nav.detail) return <TokenDetail token={nav.detail} nav={nav} portfolio={portfolio} />
  const CurrentTab = screens[nav.tab]
  // Reset the chart range on portfolio changes, never on price updates.
  const { id, since } = portfolio.current
  const key = nav.tab === 'Explore' ? undefined : [id, since, nav.real].join(':')
  return <CurrentTab key={key} nav={nav} portfolio={portfolio} />
}
