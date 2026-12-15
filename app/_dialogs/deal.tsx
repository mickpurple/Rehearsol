import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, ShieldCheck } from 'lucide-react'
import { money, number, short } from '@/lib/format'
import { EXPIRES, PRICE_MAX_AGE } from '@/lib/portfolio'
import type { Intent } from '@/lib/journal'
import type { ScreenProps } from '../_components/screen'
import { Destination } from './portfolios'
import { warning } from '@/lib/insights'
import { MentorCard } from '../_components/mentor-card'
import { TradeIntent } from './trade-intent'
import { request, errText } from '@/lib/request'
import { known, USD, type Token, type Quote } from '@/lib/tokens'
import { TokenIcon } from '../_components/ui'

type DealProps = ScreenProps & {
  token: Token
  kind: 'buy' | 'sell'
  onFill: (quote: Quote, intent: Intent) => Promise<void>
  close: () => void
}

export function Deal({ token, nav, portfolio, kind, onFill, close }: DealProps) {
  const { current, session, prices, offline } = portfolio
  const { hidden } = nav
  const [intent, setIntent] = useState<Intent>({})
  const selling = kind === 'sell'
  // Keep the text as typed so a trailing decimal point is allowed.
  const [rawAmount, setRawAmount] = useState(selling ? '' : '25')
  const [review, setReview] = useState<{ quote: Quote; id: string; since: number }>()
  // Another tab can delete or reset the destination while a quote is in flight.
  const quote =
    review?.id === current.id && review.since === current.since ? review.quote : undefined
  useEffect(() => {
    if (review && !quote) {
      setReview(undefined)
      setError('Portfolio changed. Review a new quote.')
    }
  }, [review, quote])
  const [error, setError] = useState('')
  const confirming = useRef(false)
  const [busy, setBusy] = useState(false)
  const [now, setNow] = useState(Date.now)

  // Buys spend USDC. Sales spend the selected token.
  const currency = selling ? token.symbol : 'USDC'
  const available = session.holdings[selling ? token.mint : USD] || 0
  const amount = Number(rawAmount)
  const valid = Number.isFinite(amount) && amount > 0 && amount <= available

  // A market price can still be current after the quote expires.
  const price = prices[token.mint]
  const live =
    !offline &&
    price &&
    now - price.time < PRICE_MAX_AGE &&
    prices[USD] &&
    now - prices[USD].time < PRICE_MAX_AGE
  const remaining = quote ? EXPIRES - (now - quote.time) : 0
  const fresh = remaining > 0
  const caution = live
    ? warning({
        session,
        prices,
        token,
        side: kind,
        amount: quote && !fresh ? 0 : amount,
        quote: fresh ? quote : undefined,
        reason: intent.reason,
        now,
        hidden,
      })
    : undefined

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  async function submit() {
    if (confirming.current) return
    // Always let the user review a replacement quote before filling it.
    if (quote && fresh && Date.now() - quote.time < EXPIRES) {
      confirming.current = true
      setBusy(true)
      try {
        await onFill(quote, intent)
      } finally {
        confirming.current = false
        setBusy(false)
      }
      return
    }

    setBusy(true)
    portfolio.dismissError()
    setError('')
    try {
      const preview = await request<Quote>('/api/quote', {
        mint: token.mint,
        side: kind,
        amount,
        decimals: token.decimals,
      })
      setNow(Date.now())
      setReview({ quote: preview, id: current.id, since: current.since })
    } catch (error) {
      setError(errText(error))
    } finally {
      setBusy(false)
    }
  }

  function actionLabel() {
    if (busy) return confirming.current ? 'Saving trade…' : 'Getting quote…'
    if (!quote) return error ? 'Retry quote' : 'Review quote'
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
      <Destination nav={nav} portfolio={portfolio} locked={busy || !!quote} />
      {quote ? (
        <QuoteReview
          quote={quote}
          symbol={token.symbol}
          remaining={remaining}
          busy={busy}
          onEdit={() => {
            portfolio.dismissError()
            setReview(undefined)
            setError('')
          }}
        />
      ) : (
        <>
          <label className="field">
            {selling ? 'Quantity to sell' : 'Amount to spend'}
            <span>
              <input
                inputMode="decimal"
                aria-label="Amount"
                value={rawAmount}
                placeholder="0"
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value
                  setError('')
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
                onClick={() => {
                  setError('')
                  setRawAmount(String(selling ? (available * preset) / 100 : preset))
                }}
              >
                {selling ? preset + '%' : money(preset).split('.')[0]}
              </button>
            ))}
          </div>
          <p className="note">
            Available · {number(available, 10)} {currency}
          </p>
        </>
      )}
      <TradeIntent
        key={quote ? 'review' : 'entry'}
        selling={selling}
        intent={intent}
        onChange={setIntent}
      />
      {!session.pendingUSD && amount > available && (
        <p className="warn">
          {!selling && !available && session.mirror
            ? 'No practice USDC. Sell part of a copied holding first to fund a practice buy.'
            : 'Not enough ' + currency + ' in practice.'}
        </p>
      )}
      {!live &&
        (portfolio.refreshing ? (
          <p role="status" className="note">
            Checking prices…
          </p>
        ) : (
          <button className="warn" onClick={nav.refresh}>
            Current price unavailable. Retry prices
          </button>
        ))}
      <MentorCard insight={caution} warning />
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
        disabled={!valid || busy || !live || !!session.pendingUSD}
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
