import { Modes, Screen, type ScreenProps } from '../_components/screen'
import { Discovery } from '../_components/token-list'

export function Explore({ nav, portfolio }: ScreenProps) {
  const hero = (
    <>
      <h1 className="title">Explore</h1>
      <Modes nav={nav} hasWallet={!!portfolio.wallet} />
    </>
  )
  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      <Discovery discovery={nav.discovery} prices={portfolio.prices} onSelect={nav.select} />
    </Screen>
  )
}
