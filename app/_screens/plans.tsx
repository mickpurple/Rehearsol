import { CalendarPlus, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { date, number } from '@/lib/format'
import { togglePlan, type Plan } from '@/lib/session'
import { TokenIcon } from '../_components/ui'
import { Screen, type ScreenProps } from '../_components/screen'

function planStatus(plan: Plan, now: number) {
  if (plan.paused) return 'Paused'
  if (plan.due <= now) return 'Due · waiting for quote and funds'
  return 'Next ' + date(plan.due)
}

export function Plans({ nav, portfolio }: ScreenProps) {
  const { session, update, tokens, now } = portfolio

  function remove(target: Plan) {
    if (!confirm('Remove this practice plan?')) return
    update((current) => ({ ...current, plans: current.plans.filter((plan) => plan !== target) }))
  }

  const hero = (
    <>
      <h1 className="title">Plans</h1>
      <p>Recurring purchases with virtual USDC</p>
    </>
  )

  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero}>
      {!session.plans.length && (
        <div className="empty">
          <CalendarPlus />
          <h2>Start a practice plan</h2>
          <p>
            Pick a token and an amount. We’ll simulate repeat buys using current Jupiter quotes
            while the app is open.
          </p>
        </div>
      )}
      {/* The runner stays active even when this screen is closed. */}
      {session.plans.map((plan) => (
        <article key={plan.mint}>
          <div className="pair">
            <TokenIcon token={tokens[plan.mint]} />
            <strong>{tokens[plan.mint].symbol}</strong>
            <b>{number(plan.amount)} USDC</b>
          </div>
          <p>
            {plan.days === 1 ? 'Daily' : plan.days === 7 ? 'Weekly' : 'Every two weeks'} ·{' '}
            {planStatus(plan, now)}
          </p>
          <div className="chips">
            <button onClick={() => update((current) => togglePlan(current, plan))}>
              {plan.paused ? (
                <>
                  <Play /> Resume
                </>
              ) : (
                <>
                  <Pause /> Pause
                </>
              )}
            </button>
            <button onClick={() => remove(plan)}>
              <Trash2 /> Remove
            </button>
          </div>
        </article>
      ))}
      <button className="primary wide" onClick={() => nav.pick('plan')}>
        <Plus /> New plan
      </button>
      <p className="note">
        Runs on this device while open. Missed intervals won’t be charged together. No real money is
        spent.
      </p>
    </Screen>
  )
}
