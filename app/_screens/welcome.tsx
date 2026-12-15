import { useRef, useState } from 'react'
import { money } from '@/lib/format'
import { fresh, type Session } from '@/lib/session'
import type { ScreenProps } from '../_components/screen'
import { Brand, Sheet } from '../_components/ui'
import { WatchWallet } from '../_dialogs/wallet'

// Illustration only. Never feed these offsets to the portfolio or market hooks.
const practice = [
  0, 3, 5, 4, 8, 9, 8, 10, 12, 7, 5, 7, 6, 4, 0, -2, -1, 4, 7, 11, 10, 12, 15, 16, 22, 25, 24, 20,
  18, 21, 22, 25, 23, 26, 30, 31, 36, 39, 38, 36, 31, 30, 32, 34, 37, 35, 34, 37, 36,
]
const held = [
  0, 3, 5, 4, 8, 9, 8, 10, 12, 10, 8, 10, 9, 7, 4, 3, 5, 7, 8, 9, 8, 6, 7, 4, 5, 4, 2, 1, 3, 1, 0,
  -2, -3, -7, -6, -8, -7, -5, -7, -9, -10, -8, -9, -12, -14, -15, -13, -11, -12,
]

function ExampleWeek() {
  const [replay, setReplay] = useState(0)
  return (
    <figure className="exampleWeek">
      <figcaption>
        Example week
        <button
          className="link"
          aria-label="Replay example week"
          onClick={() => setReplay(replay + 1)}
        >
          Replay
        </button>
      </figcaption>
      <svg
        key={replay}
        viewBox="0 0 336 114"
        role="img"
        aria-label="Both start at $1,000. Practice ends above holding after seven days."
      >
        {[held, practice].map((values) => {
          const solid = values === practice
          const y = (value: number) => 78 - 1.62 * value
          return (
            <g key={solid ? 'practice' : 'held'} stroke={solid ? 'currentColor' : '#176650'}>
              <polyline
                points={values
                  .map((v, i) => [6 + (324 * i) / (values.length - 1), y(v)].join(','))
                  .join(' ')}
                fill="none"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeDasharray={solid ? undefined : '6 5'}
              />
              <circle
                cx="330"
                cy={y(values.at(-1)!)}
                r="4.4"
                fill={solid ? 'var(--marker)' : '#66cfb0'}
                strokeWidth="1.5"
              />
            </g>
          )
        })}
      </svg>
      <div className="weekDays">
        Day 1<span>Day 7</span>
      </div>
      <div className="group">
        <div className="weekRow">
          Practice<b>{money(1000 + practice.at(-1)!)}</b>
        </div>
        <div className="weekRow">
          If held<b>{money(1000 + held.at(-1)!)}</b>
        </div>
      </div>
    </figure>
  )
}

type Setup = { busy: boolean; start: (session: Session) => void }
function StartingBalance({ busy, start }: Setup) {
  const [entry, setEntry] = useState('1000')
  const field = useRef<HTMLInputElement>(null)
  const amount = Number(entry)
  const valid = /^\d+(\.\d{1,2})?$/.test(entry) && amount >= 1 && amount <= 1e7
  const choices = [100, 500, 1000]
  return (
    <>
      <p>Choose how much virtual money to practice with.</p>
      <label className="field">
        <span>
          $
          <input
            ref={field}
            aria-label="Starting dollars"
            aria-describedby="budgetHelp"
            aria-invalid={!valid && !!entry}
            inputMode="decimal"
            value={entry}
            disabled={busy}
            onChange={(event) => setEntry(event.target.value)}
          />
        </span>
      </label>
      <div className="chips" role="group" aria-label="Starting balance">
        {choices.map((value) => (
          <button
            key={value}
            disabled={busy}
            aria-pressed={amount === value}
            onClick={() => setEntry(String(value))}
          >
            {money(value).split('.')[0]}
          </button>
        ))}
        <button
          disabled={busy}
          aria-pressed={!choices.includes(amount)}
          onClick={() => {
            setEntry('')
            field.current?.focus()
          }}
        >
          Custom
        </button>
      </div>
      <p className={valid || !entry ? 'note' : 'warn'} id="budgetHelp" aria-live="polite">
        {valid
          ? 'Your dollars convert to virtual USDC at the first live rate.'
          : 'Enter $1 to $10 million with up to two decimal places.'}
      </p>
      <button
        className="primary wide"
        disabled={!valid || busy}
        onClick={() => start(fresh(amount))}
      >
        {busy ? 'Saving…' : 'Start practicing'}
      </button>
    </>
  )
}

export function Welcome(props: ScreenProps) {
  const { portfolio } = props
  const [step, setStep] = useState<'balance' | 'wallet'>()
  const [busy, setBusy] = useState(false)
  function back() {
    if (busy) return
    portfolio.dismissError()
    setStep(undefined)
  }
  async function start(initial: Session) {
    setBusy(true)
    const result = await portfolio.save({ initial })
    if (!result) setBusy(false)
  }
  return (
    <main className="welcome">
      <Brand />
      <div className="welcomeMessage">
        <h1>
          What if you
          <br /> traded differently?
        </h1>
        <p>Practice with live Solana prices. See how your trades compare with simply holding.</p>
      </div>
      <ExampleWeek />
      <div className="welcomeActions">
        <button className="primary" onClick={() => setStep('balance')}>
          Start with virtual money
        </button>
        <button className="secondary" onClick={() => setStep('wallet')}>
          Mirror my wallet
        </button>
        <small>No real money moves.</small>
      </div>
      {step && (
        <Sheet title={step === 'balance' ? 'Starting balance' : 'Mirror my wallet'} close={back}>
          {step === 'balance' ? (
            <StartingBalance busy={busy} start={start} />
          ) : (
            <WatchWallet {...props} setup={{ start, busy }} />
          )}
          {portfolio.saveError && (
            <p className="warn" role="alert">
              {portfolio.saveError}
            </p>
          )}
        </Sheet>
      )}
    </main>
  )
}
