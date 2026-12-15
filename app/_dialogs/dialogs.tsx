import { fillPractice, selectedPractice } from '@/lib/portfolios'
import type { Intent } from '@/lib/journal'
import { type Quote } from '@/lib/tokens'
import { ReviewHoldings } from './review-holdings'
import { Deal } from './deal'
import { Sheet } from '../_components/ui'
import type { ScreenProps } from '../_components/screen'
import { Discovery } from '../_components/token-list'
import { Performance, StartingHoldings } from '../_components/performance'
import type { Modal } from '../_hooks/use-navigation'
import { TradeDetails } from './trade-details'
import { ChoosePractice, Manage, Switcher } from './portfolios'
import { DeletePractice, EditPractice, PracticeBalance } from './edit-portfolio'
import { Settings } from './settings'
import { MirrorWallet, WatchWallet } from './wallet'

type DialogProps = ScreenProps & { modal: Modal }

function title(modal: Modal) {
  return {
    settings: 'Settings',
    switcher: 'Your portfolios',
    create: 'New practice portfolio',
    manage: 'Manage portfolios',
    edit: 'Edit portfolio',
    delete: 'Delete portfolio?',
    choose: 'Practice portfolio',
    benchmark: 'Compare with',
    copies: 'Choose a wallet copy',
    holdings: 'Holdings',
    wallet: 'Watch a wallet',
    mirror: 'Mirror this wallet',
    balance: 'Practice balance',
    trade: 'Trade comparison',
    picker: 'Choose a token',
    analysis: 'Practice P&L',
    held: 'If you held',
    buy: 'Practice buy',
    sell: 'Practice sell',
  }[modal.kind]
}

export function Dialogs({ nav, portfolio, modal }: DialogProps) {
  return (
    <Sheet key={modal.kind} title={title(modal)} close={nav.close}>
      {portfolio.saveError && (
        <p role="alert" className="warn">
          {portfolio.saveError}
        </p>
      )}
      <Content nav={nav} portfolio={portfolio} modal={modal} />
    </Sheet>
  )
}

function Content({ nav, portfolio, modal }: DialogProps) {
  switch (modal.kind) {
    case 'held':
      return <StartingHoldings nav={nav} portfolio={portfolio} />
    case 'analysis':
      return <Performance nav={nav} portfolio={portfolio} />
    case 'settings':
      return <Settings nav={nav} portfolio={portfolio} />
    case 'switcher':
      return <Switcher nav={nav} portfolio={portfolio} />
    case 'manage':
      return <Manage nav={nav} portfolio={portfolio} />
    case 'holdings':
      return <ReviewHoldings nav={nav} portfolio={portfolio} id={modal.id} />
    case 'copies':
    case 'choose':
    case 'benchmark':
      return <ChoosePractice nav={nav} portfolio={portfolio} mode={modal.kind} />
    case 'create':
      return <PracticeBalance nav={nav} portfolio={portfolio} />
    case 'edit':
    case 'delete':
    case 'balance': {
      const item = portfolio.book.portfolios.find((p) => p.id === modal.id)
      if (!item) return <p>This portfolio no longer exists.</p>
      if (modal.kind === 'edit') return <EditPractice nav={nav} portfolio={portfolio} item={item} />
      if (modal.kind === 'delete')
        return <DeletePractice nav={nav} portfolio={portfolio} item={item} />
      return <PracticeBalance nav={nav} portfolio={portfolio} item={item} />
    }
    case 'trade':
      return (
        <TradeDetails nav={nav} portfolio={portfolio} trade={modal.trade} token={modal.token} />
      )
    case 'wallet':
      return <WatchWallet nav={nav} portfolio={portfolio} />
    case 'mirror':
      return <MirrorWallet nav={nav} portfolio={portfolio} initialName={modal.name} />
    case 'picker':
      return (
        <Discovery
          refreshing={portfolio.refreshing}
          discovery={nav.discovery}
          prices={portfolio.prices}
          session={portfolio.session}
          picking
          onSelect={(token) => nav.open({ kind: 'buy', token })}
        />
      )
  }

  // The remaining dialogs share the same practice form.
  const { token, kind } = modal
  const { prices, current, save } = portfolio
  async function fill(quote: Quote, intent: Intent) {
    const next = await save((book) =>
      fillPractice(book, current, token, quote, prices, Date.now(), intent),
    )
    if (!next) return
    nav.go('Home', false)
    nav.notify({ kind: 'trade', token, trade: selectedPractice(next).trades[0] })
  }

  return (
    <Deal
      token={token}
      nav={nav}
      portfolio={portfolio}
      kind={kind}
      onFill={fill}
      close={nav.close}
    />
  )
}
