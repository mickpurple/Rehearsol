import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'
import { PRICE_MAX_AGE } from '@/lib/portfolio'
import { errText, request } from '@/lib/request'
import { settle, type Plan, type Session } from '@/lib/session'
import { known, USD, type Prices, type Quote } from '@/lib/tokens'
import type { UpdateSession } from './use-session'

type RunnerOptions = {
  active: boolean
  latest: RefObject<Session>
  update: UpdateSession
  prices: Prices
  notify: (message: string) => void
}

export function usePlanRunner({ active, latest, update, prices, notify }: RunnerOptions) {
  const running = useRef(false)

  // Read the latest prices for each plan, even if a refresh happened mid-batch.
  const buy = useEffectEvent(async (plan: Plan) => {
    const session = latest.current
    const token = known[plan.mint] ?? session.tokens.find((item) => item.mint === plan.mint)
    const price = prices[plan.mint]
    if (!active || !session.plans.includes(plan) || !token || !price) return
    if (Date.now() - price.time >= PRICE_MAX_AGE) return
    if ((session.holdings[USD] || 0) < plan.amount)
      throw Error('Plan due. Not enough virtual USDC.')

    const quote = await request<Quote>('/api/quote', {
      mint: token.mint,
      side: 'buy',
      amount: plan.amount,
      decimals: token.decimals,
    })
    // Settlement rechecks the balance and whether the plan was paused or removed.
    update((current) => settle(current, token, quote, prices[USD]?.usd, plan))
    notify('Practice plan filled · ' + token.symbol)
  })

  const run = useEffectEvent(async () => {
    if (!active || running.current || document.hidden) return
    running.current = true
    try {
      // Run one at a time so each plan sees what the last one spent.
      for (const plan of latest.current.plans) {
        if (document.hidden) break
        if (plan.paused || plan.due > Date.now()) continue
        try {
          await buy(plan)
        } catch (error) {
          // An unsuccessful purchase stays due for the next check.
          notify(errText(error))
        }
      }
    } finally {
      running.current = false
    }
  })

  useEffect(() => {
    if (active) run()
  }, [active, prices])

  useEffect(() => {
    if (!active) return
    const timer = setInterval(run, 60_000)
    document.addEventListener('visibilitychange', run)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', run)
    }
  }, [active])
}
