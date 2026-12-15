import { Screen, type ScreenProps } from '../_components/screen'
import { Discovery } from '../_components/token-list'

export function Explore({ nav, portfolio }: ScreenProps) {
  const hero = (
    <div className="titleRow">
      <h1 className="title">Explore</h1>
    </div>
  )
  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero} layout="list">
      <Discovery
        refreshing={portfolio.refreshing}
        discovery={nav.discovery}
        prices={portfolio.prices}
        session={portfolio.session}
        retry={nav.retry}
        onSelect={nav.select}
      />
    </Screen>
  )
}
