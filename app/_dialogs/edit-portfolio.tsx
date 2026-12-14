import { useState } from 'react'
import { Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { money } from '@/lib/format'
import { hasActivity } from '@/lib/dashboard'
import {
  activate,
  checkEdit,
  createPractice,
  deletePractice,
  nameIssue,
  renamePractice,
  resetPractice,
  suggestedName,
  type Practice,
} from '@/lib/portfolios'
import { fresh } from '@/lib/session'
import type { ScreenProps } from '../_components/screen'

export function NameField({
  name,
  setName,
  issue,
}: {
  name: string
  setName: (value: string) => void
  issue?: string
}) {
  return (
    <>
      <label className="field">
        Portfolio name
        <input
          maxLength={32}
          value={name}
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      {issue && name.length > 0 && (
        <p role="alert" className="note">
          {issue}
        </p>
      )}
    </>
  )
}

export function EditPractice({ nav, portfolio, item }: ScreenProps & { item: Practice }) {
  const [original] = useState(item)
  const [name, setName] = useState(item.name)
  const issue = nameIssue(portfolio.book, name, item.id)
  return (
    <>
      <NameField name={name} setName={setName} issue={issue} />
      <button
        className="primary"
        disabled={!!issue || item.name === name.trim()}
        onClick={async () => {
          const saved = await portfolio.save((book) => {
            checkEdit(book, original, false)
            return renamePractice(book, item.id, name)
          }, 'edit')
          if (saved) nav.open({ kind: 'manage' })
        }}
      >
        <Pencil /> Save name
      </button>
      <button className="row" onClick={() => nav.open({ kind: 'balance', id: item.id })}>
        Reset practice balance <RotateCcw />
      </button>
      {portfolio.peers.length > 0 && (
        <button className="row danger" onClick={() => nav.open({ kind: 'delete', id: item.id })}>
          Delete portfolio <Trash2 />
        </button>
      )}
    </>
  )
}

export function DeletePractice({ nav, portfolio, item }: ScreenProps & { item: Practice }) {
  const [original] = useState(item)
  return (
    <>
      <p>
        Delete <strong>{item.name}</strong> and its practice trades, notes and history? This cannot
        be undone.
      </p>
      <button
        className="primary wide danger"
        disabled={!portfolio.peers.length}
        onClick={async () => {
          const saved = await portfolio.save((book) => {
            checkEdit(book, original)
            if (book.portfolios.length === 1) throw Error('Keep at least one practice portfolio.')
            return deletePractice(book, item.id)
          }, 'edit')
          if (!saved) return
          nav.go('Home', false)
          nav.notify('Portfolio deleted')
        }}
      >
        Delete portfolio
      </button>
      <button className="subtle" onClick={() => nav.open({ kind: 'edit', id: item.id })}>
        Cancel
      </button>
    </>
  )
}

// Creation and reset share the same budget controls. Reset targets the named portfolio only.
export function PracticeBalance({ nav, portfolio, item }: ScreenProps & { item?: Practice }) {
  const [original] = useState(item)
  const [entry, setEntry] = useState(String(item?.start ?? 1000))
  const [name, setName] = useState(() =>
    suggestedName(portfolio.book, 'Practice ' + (portfolio.book.portfolios.length + 1)),
  )
  const [copy, setCopy] = useState(false)
  const amount = Number(entry)
  const issue = !item ? nameIssue(portfolio.book, name) : undefined

  async function submit() {
    if (copy) {
      nav.open({ kind: 'mirror', name: name.trim() })
      return
    }
    const saved = await portfolio.save((book) => {
      if (!original) return createPractice(book, name, fresh(amount))
      checkEdit(book, original)
      return activate(resetPractice(book, original.id, amount), original.id)
    })
    if (!saved) return
    nav.go('Home', false)
    nav.notify(item ? 'Practice balance updated' : 'Portfolio created')
  }

  return (
    <>
      {item ? (
        portfolio.peers.length > 0 && <strong>{item.name}</strong>
      ) : (
        <NameField name={name} setName={setName} issue={issue} />
      )}
      {!item && portfolio.wallet && (
        <div className="chips segmented" role="group" aria-label="Start with">
          <button aria-pressed={!copy} onClick={() => setCopy(false)}>
            Virtual balance
          </button>
          <button aria-pressed={copy} onClick={() => setCopy(true)}>
            Wallet copy
          </button>
        </div>
      )}
      {copy ? (
        <p className="note">Review the supported holdings in your watched wallet before copying.</p>
      ) : (
        <>
          <label className="field">
            Starting balance in USD
            <span>
              <input
                aria-label="Starting balance"
                type="number"
                min="1"
                max="10000000"
                value={entry}
                onChange={(event) => setEntry(event.target.value)}
              />{' '}
              USD
            </span>
          </label>
          <div className="chips">
            {[100, 500, 1000, 5000].map((value) => (
              <button key={value} onClick={() => setEntry(String(value))}>
                {money(value).split('.')[0]}
              </button>
            ))}
          </div>
          <p className="note">
            Choose $1 to $10 million. Your dollars convert to virtual USDC at the current rate.
            {item && ' This resets the holdings, trades, notes and history in this portfolio.'}
          </p>
        </>
      )}
      <button
        className="primary wide"
        disabled={!!issue || (copy ? !portfolio.wallet : !(amount >= 1 && amount <= 1e7))}
        onClick={submit}
      >
        {copy
          ? 'Review wallet copy'
          : !item
            ? 'Create portfolio'
            : hasActivity(item)
              ? 'Reset practice portfolio'
              : 'Set balance'}
      </button>
    </>
  )
}
