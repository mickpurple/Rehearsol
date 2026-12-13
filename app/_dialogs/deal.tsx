import { useEffect, useState } from 'react'
import { ArrowRight, Check, ShieldCheck } from 'lucide-react'
import { money, number, date, short } from '@/lib/format'
import { DAY, EXPIRES, PRICE_MAX_AGE } from '@/lib/portfolio'
import { riskNotes } from '@/lib/discovery'
import { request, errText } from '@/lib/request'
import type { Plan } from '@/lib/session'
import { known, USD, type Token, type Quote, type Holdings, type Prices } from '@/lib/tokens'
import { TokenIcon } from '../_components/ui'

const intervals = [
  { days: 1, label: 'Daily' },
  { days: 7, label: 'Weekly' },
  { days: 14, label: 'Every 2 weeks' },
]

type DealProps = {
  token: Token
  prices: Prices
  balances: Holdings
  kind: 'buy' | 'sell' | 'plan'
  hasPlan: boolean
  onFill: (quote: Quote) => void
  onPlan: (plan: Plan) => void
  close: () => void
}

export function Deal({ token, prices, balances, kind, hasPlan, onFill, onPlan, close }: DealProps) {
  const selling = kind === 'sell'
  const planning = kind === 'plan'
  const duplicatePlan = planning && hasPlan

  // Keep the text as typed so a trailing decimal point is allowed.
  const [rawAmount, setRawAmount] = useState(selling ? '' : '25')
  const [days, setDays] = useState(7)
  const [quote, setQuote] = useState<Quote>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)

  // Buys and plans spend USDC. Sales spend the selected token.
  const currency = selling ? token.symbol : 'USDC'
  const available = balances[selling ? token.mint : USD] || 0
  const amount = Number(rawAmount)
  const valid = Number.isFinite(amount) && amount > 0 && amount <= available

  // A market price can still be current after the quote expires.
  const price = prices[token.mint]
  const live =
    price &&
    now - price.time < PRICE_MAX_AGE &&
    prices[USD] &&
    now - prices[USD].time < PRICE_MAX_AGE
  const risks = riskNotes(token, price)
  const remaining = quote ? EXPIRES - (now - quote.time) : 0
  const fresh = remaining > 0

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  async function submit() {
    // Plans request a quote only when a purchase is due.
    if (planning) {
      onPlan({ mint: token.mint, days, amount, due: Date.now() + days * DAY, paused: false })
      return
    }

    // Always let the user review a replacement quote before filling it.
    if (quote && fresh && Date.now() - quote.time < EXPIRES) {
      onFill(quote)
      return
    }

    setBusy(true)
    setError('')
    try {
      const preview = await request<Quote>('/api/quote', {
        mint: token.mint,
        side: kind,
        amount,
        decimals: token.decimals,
      })
      setNow(Date.now())
      setQuote(preview)
    } catch (error) {
      setError(errText(error))
    } finally {
      setBusy(false)
    }
  }

  function actionLabel() {
    if (planning) return 'Create practice plan'
    if (busy) return 'Getting quote…'
    if (!quote) return 'Review quote'
    return fresh ? 'Confirm practice ' + kind : 'Refresh quote'
  }

  return (
    <>
      <div className="pair">
        <TokenIcon token={token} />
        <strong>{token.name}</strong>
        <small className="tag">Practice</small>
      </div>
      {/* Tokens can share a name. Keep the mint visible during review. */}
      {!known[token.mint] && (
        <small>
          {token.symbol} · Mint {short(token.mint)}
        </small>
      )}
      {duplicatePlan && (
        <p className="warn" role="alert">
          A plan for this token already exists. Manage it in Plans.
        </p>
      )}
      {quote ? (
        <QuoteReview
          quote={quote}
          symbol={token.symbol}
          remaining={remaining}
          busy={busy}
          onEdit={() => {
            setQuote(undefined)
            setError('')
          }}
        />
      ) : (
        <>
          <label className="field">
            {planning ? 'Amount per purchase' : selling ? 'Quantity to sell' : 'Amount to spend'}
            <span>
              <input
                inputMode="decimal"
                aria-label="Amount"
                value={rawAmount}
                placeholder="0"
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value
                  if (/^\d{0,14}(\.\d{0,15})?$/.test(value)) setRawAmount(value)
                }}
              />
              {currency}
            </span>
          </label>
          <div className="chips">
            {(selling ? [25, 50, 75, 100] : [10, 25, 50, 100]).map((preset) => (
              <button
                key={preset}
                disabled={busy}
                onClick={() => setRawAmount(String(selling ? (available * preset) / 100 : preset))}
              >
                {selling ? preset + '%' : money(preset).split('.')[0]}
              </button>
            ))}
          </div>
          <p className="note">
            Available · {number(available, 10)} {currency}
          </p>
          {planning && <Schedule days={days} now={now} onChange={setDays} />}
        </>
      )}
      {amount > available && <p className="warn">Not enough {currency} in practice.</p>}
      {!live && <p className="warn">Waiting for a current price.</p>}
      {live && risks.length > 0 && <p className="warn">{risks[0]}</p>}
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      <p className="safety">
        <ShieldCheck size={17} /> Virtual funds only. Your wallet stays untouched.
      </p>
      <button
        className="primary wide"
        disabled={!valid || busy || !live || duplicatePlan}
        onClick={submit}
      >
        {actionLabel()}
        {fresh ? <Check /> : <ArrowRight />}
      </button>
      <button className="subtle wide" onClick={close}>
        Cancel
      </button>
    </>
  )
}

function Schedule({
  days,
  now,
  onChange,
}: {
  days: number
  now: number
  onChange: (days: number) => void
}) {
  return (
    <>
      <strong>Repeat</strong>
      <div className="chips">
        {intervals.map((interval) => (
          <button
            key={interval.days}
            aria-pressed={days === interval.days}
            onClick={() => onChange(interval.days)}
          >
            {interval.label}
          </button>
        ))}
      </div>
      <p className="note">
        First purchase on {date(now + days * DAY)}. Runs when you open the app or keep it open.
        Missed intervals are skipped. A failed quote leaves the plan due.
      </p>
    </>
  )
}

function QuoteReview({
  quote,
  symbol,
  remaining,
  busy,
  onEdit,
}: {
  quote: Quote
  symbol: string
  remaining: number
  busy: boolean
  onEdit: () => void
}) {
  const buying = quote.input === USD
  return (
    <>
      <div className="summary">
        <span>You give</span>
        <b>
          {number(quote.amount, 12)} {buying ? 'USDC' : symbol}
        </b>
      </div>
      <div className="summary">
        <span>You get</span>
        <b>
          {number(quote.received, 12)} {buying ? symbol : 'USDC'}
        </b>
      </div>
      <p className="note">
        Jupiter estimate ·{' '}
        {remaining > 0 ? Math.ceil(remaining / 1000) + 's remaining' : 'Quote expired'}. Network
        fees and changes after the quote are excluded.
      </p>
      <button className="subtle" disabled={busy} onClick={onEdit}>
        Edit amount
      </button>
    </>
  )
}
