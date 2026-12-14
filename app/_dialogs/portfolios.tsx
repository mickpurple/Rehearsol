import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, Layers, Plus, RotateCcw, Wallet } from 'lucide-react'
import { balance, short } from '@/lib/format'
import { valueOf } from '@/lib/portfolio'
import { activate, type Practice } from '@/lib/portfolios'
import type { ScreenProps } from '../_components/screen'

type RowsProps = ScreenProps & {
  items?: Practice[]
  selected?: string
  onSelect: (id: string) => void
  editing?: boolean
}

// Use the same name, balance and selection mark everywhere a practice can be chosen.
function PracticeRows({ nav, portfolio, items, selected, onSelect, editing }: RowsProps) {
  return (
    <div className="group practiceRows">
      {(items ?? portfolio.book.portfolios).map((p) => {
        const { total, missing } = valueOf(p.holdings, portfolio.prices)
        const chosen = p.id === selected
        return (
          <button
            className="row"
            key={p.id}
            aria-pressed={editing ? undefined : chosen}
            onClick={() => onSelect(p.id)}
          >
            <span className="practiceIcon">
              <Layers />
            </span>
            <span>
              {p.name}
              <small>
                {!portfolio.live || missing || p.pendingUSD
                  ? 'Waiting for prices'
                  : balance(total, nav.hidden)}
                {p.mirror && ' · Wallet copy'}
              </small>
            </span>
            {editing ? <ChevronRight /> : chosen && <Check />}
          </button>
        )
      })}
    </div>
  )
}

export function Switcher({ nav, portfolio }: ScreenProps) {
  const { wallet, current, peers, save } = portfolio
  return (
    <>
      <div className="caption">Practice</div>
      <PracticeRows
        nav={nav}
        portfolio={portfolio}
        selected={nav.real ? undefined : current.id}
        onSelect={async (id) => {
          if (!(await save((book) => activate(book, id)))) return
          nav.go('Home', false)
        }}
      />
      <button className="link addPractice" onClick={() => nav.open({ kind: 'create' })}>
        <Plus /> Create portfolio
      </button>
      <div className="caption">Watch only</div>
      <div className="group practiceRows">
        <button
          className="row"
          aria-pressed={nav.real}
          onClick={() => (wallet ? nav.go('Home', true) : nav.open({ kind: 'wallet' }))}
        >
          <span className="practiceIcon walletIcon">
            <Wallet />
          </span>
          <span>
            {wallet ? short(wallet.address) : 'Watch a wallet'}
            {wallet && (
              <small>
                {portfolio.live && portfolio.walletReady
                  ? balance(portfolio.actual.total, nav.hidden)
                  : 'Waiting for wallet'}
              </small>
            )}
          </span>
          {nav.real ? <Check /> : !wallet && <ChevronRight />}
        </button>
      </div>
      {peers.length > 0 && (
        <button className="compareLink" onClick={() => nav.open({ kind: 'manage' })}>
          Manage portfolios <ChevronRight />
        </button>
      )}
    </>
  )
}

export function ChoosePractice({
  nav,
  portfolio,
  benchmark = false,
}: ScreenProps & { benchmark?: boolean }) {
  const { current, peers, save } = portfolio
  const other = peers.find((p) => p.id === nav.benchmarkId)
  async function choose(id?: string) {
    if (benchmark) nav.setBenchmarkId(id)
    else if (id) {
      if (!(await save((book) => activate(book, id)))) return
      if (other?.id === id) nav.setBenchmarkId(current.id)
      nav.setTradePage(0)
    }
    nav.close()
  }
  return (
    <>
      {benchmark && (
        <div className="group practiceRows">
          <button className="row" aria-pressed={!other} onClick={() => choose()}>
            <span className="practiceIcon">
              <RotateCcw />
            </span>
            <span>
              If held<small>Keep your starting holdings</small>
            </span>
            {!other && <Check />}
          </button>
        </div>
      )}
      <PracticeRows
        nav={nav}
        portfolio={portfolio}
        items={benchmark ? peers : undefined}
        selected={benchmark ? other?.id : current.id}
        onSelect={choose}
      />
    </>
  )
}

// The trade sheet stays open, so switching a destination doesn't discard the draft.
export function Destination({ nav, portfolio, locked }: ScreenProps & { locked: boolean }) {
  const [open, setOpen] = useState(false)
  if (!portfolio.peers.length) return null
  return (
    <>
      <button
        className="destination"
        aria-expanded={open}
        disabled={locked}
        onClick={() => setOpen(!open)}
      >
        Portfolio <strong>{portfolio.current.name}</strong> {!locked && <ChevronDown />}
      </button>
      {open && !locked && (
        <PracticeRows
          nav={nav}
          portfolio={portfolio}
          selected={portfolio.current.id}
          onSelect={async (id) => {
            if (!(await portfolio.save((book) => activate(book, id)))) return
            setOpen(false)
          }}
        />
      )}
    </>
  )
}

export function Manage({ nav, portfolio }: ScreenProps) {
  return (
    <>
      <PracticeRows
        nav={nav}
        portfolio={portfolio}
        editing
        onSelect={(id) => nav.open({ kind: 'edit', id })}
      />
      <button className="primary wide" onClick={() => nav.open({ kind: 'create' })}>
        <Plus /> Create portfolio
      </button>
    </>
  )
}
