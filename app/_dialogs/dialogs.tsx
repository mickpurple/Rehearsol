import { errText } from '@/lib/request'
import { addPlan, settle, type Plan } from '@/lib/session'
import { USD, type Quote } from '@/lib/tokens'
import { Deal } from './deal'
import { Sheet } from '../_components/ui'
import type { ScreenProps } from '../_components/screen'
import { Discovery } from '../_components/token-list'
import { Performance } from '../_components/performance'
import type { Modal } from '../_hooks/use-navigation'
import { PracticeBalance, PracticeHistory, Settings } from './settings'
import { MirrorWallet, WatchWallet } from './wallet'

type DialogProps = ScreenProps & { modal: Modal }

function title(modal: Modal) {
  if (modal.kind === 'picker')
    return modal.purpose === 'buy' ? 'Choose a token' : 'Choose a plan token'
  return {
    settings: 'Settings',
    wallet: 'Watch a wallet',
    mirror: 'Mirror this wallet',
    balance: 'Practice balance',
    history: 'Practice history',
    analysis: 'Practice P&L',
    buy: 'Practice buy',
    sell: 'Practice sell',
    plan: 'New practice plan',
  }[modal.kind]
}

export function Dialogs({ nav, portfolio, modal }: DialogProps) {
  return (
    <Sheet key={modal.kind} title={title(modal)} close={nav.close}>
      <Content nav={nav} portfolio={portfolio} modal={modal} />
    </Sheet>
  )
}

function Content({ nav, portfolio, modal }: DialogProps) {
  switch (modal.kind) {
    case 'analysis':
      return <Performance nav={nav} portfolio={portfolio} />
    case 'settings':
      return <Settings nav={nav} portfolio={portfolio} />
    case 'balance':
      return <PracticeBalance nav={nav} portfolio={portfolio} />
    case 'history':
      return <PracticeHistory portfolio={portfolio} />
    case 'wallet':
      return <WatchWallet nav={nav} portfolio={portfolio} />
    case 'mirror':
      return <MirrorWallet nav={nav} portfolio={portfolio} />
    case 'picker':
      return (
        <Discovery
          discovery={nav.discovery}
          prices={portfolio.prices}
          session={portfolio.session}
          picking
          onSelect={(token) => nav.open({ kind: modal.purpose, token })}
        />
      )
  }

  // The remaining dialogs share the same practice form.
  const { token, kind } = modal
  const { session, prices, offline, update } = portfolio
  function fill(quote: Quote) {
    try {
      update((current) => settle(current, token, quote, prices[USD]?.usd))
      nav.go('Home', false)
      nav.notify(
        'Practice ' + (quote.input === USD ? 'buy' : 'sale') + ' complete · ' + token.symbol,
      )
    } catch (error) {
      nav.close()
      nav.notify(errText(error))
    }
  }

  function schedule(plan: Plan) {
    try {
      update((current) => addPlan(current, token, plan))
      nav.go('Plans')
      nav.notify('Practice plan created.')
    } catch (error) {
      nav.close()
      nav.notify(errText(error))
    }
  }

  return (
    <Deal
      token={token}
      prices={offline ? {} : prices}
      balances={session.holdings}
      kind={kind}
      hasPlan={session.plans.some((plan) => plan.mint === token.mint)}
      onFill={fill}
      onPlan={schedule}
      close={nav.close}
    />
  )
}
