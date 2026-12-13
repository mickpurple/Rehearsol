'use client'

import { NavigationBar, type ScreenProps } from './_components/screen'
import { Dialogs } from './_dialogs/dialogs'
import { useNavigation } from './_hooks/use-navigation'
import { usePortfolio } from './_hooks/use-portfolio'
import { Compare } from './_screens/compare'
import { Explore } from './_screens/explore'
import { Home } from './_screens/home'
import { Plans } from './_screens/plans'
import { TokenDetail } from './_screens/token-detail'
import { Brand } from './_components/ui'

const screens = { Home, Explore, Plans, Compare }

export default function Page() {
  const nav = useNavigation()
  const selected = nav.modal && 'token' in nav.modal ? nav.modal.token : nav.detail
  const portfolio = usePortfolio(selected, nav.discovery.results, nav.retry, nav.notify)

  // Wait for the saved session before showing any balances.
  if (!portfolio.ready)
    return (
      <main className="loading">
        <Brand />
      </main>
    )

  return (
    <main className={nav.tab === 'Compare' ? 'dual' : nav.real ? 'real' : ''}>
      <ActiveScreen nav={nav} portfolio={portfolio} />
      <NavigationBar nav={nav} />
      {nav.modal && <Dialogs nav={nav} portfolio={portfolio} modal={nav.modal} />}
      {nav.notice && (
        <div role="status" className="toast">
          {nav.notice}
        </div>
      )}
    </main>
  )
}

function ActiveScreen({ nav, portfolio }: ScreenProps) {
  // A detail view keeps the current tab and search available for Back.
  if (nav.detail) return <TokenDetail token={nav.detail} nav={nav} portfolio={portfolio} />
  const CurrentTab = screens[nav.tab]
  return <CurrentTab nav={nav} portfolio={portfolio} />
}
