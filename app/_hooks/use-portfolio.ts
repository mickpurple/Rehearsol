import { useEffect } from 'react'
import { hasActivity, marketMints, observe, portfolioValues } from '@/lib/dashboard'
import { known, type Token } from '@/lib/tokens'
import { useMarket } from './use-market'
import { usePlanRunner } from './use-plan-runner'
import { useSession } from './use-session'
import { useWalletRefresh } from './use-wallet-refresh'

export type Portfolio = ReturnType<typeof usePortfolio>

export function usePortfolio(
  selected: Token | undefined,
  results: Token[],
  retry: number,
  notify: (message: string) => void,
) {
  const { ready, storageError, session, update, latest } = useSession()
  const mints = marketMints(session, selected, results)
  const market = useMarket(ready, mints, retry)
  const { prices, live, refreshing } = market
  const values = portfolioValues(session, prices)
  const { wallet, actual } = values
  const walletError = useWalletRefresh(session.wallet, retry, update)

  // A new tick alone must not trigger another observation.
  useEffect(() => {
    if (ready && live) update((current) => observe(current, prices))
  }, [ready, live, prices, session.holdings, session.pendingUSD, session.wallet, update])

  usePlanRunner({ active: ready && live, latest, update, prices, notify })

  // Keep metadata for positions and plans after leaving search.
  const tokens: Record<string, Token> = { ...known }
  for (const token of [...session.tokens, ...(wallet?.tokens ?? [])]) {
    if (!known[token.mint]) tokens[token.mint] = token
  }

  const canMirror = !!wallet && !!actual.total && !actual.missing && live && !refreshing
  return {
    ...market,
    ...values,
    session,
    update,
    ready,
    storageError,
    walletError,
    tokens,
    canMirror,
    touched: hasActivity(session),
  }
}
