import { useEffect } from 'react'
import { analyze } from '@/lib/analysis'
import type { useDiscovery } from './use-discovery'
import { hasActivity, marketMints, observe, portfolioValues } from '@/lib/dashboard'
import { known, type Token } from '@/lib/tokens'
import { useMarket } from './use-market'
import { usePlanRunner } from './use-plan-runner'
import { useSession } from './use-session'
import { useWalletRefresh } from './use-wallet-refresh'

export type Portfolio = ReturnType<typeof usePortfolio>

export function usePortfolio(
  selected: Token | undefined,
  discovery: ReturnType<typeof useDiscovery>,
  retry: number,
  notify: (message: string) => void,
) {
  const { ready, storageError, session, update, latest } = useSession()
  const { active, category, results } = discovery
  const local = category === 'watchlist' ? session.watchlist : session.recent
  const mints = marketMints(session, selected, active ? [...results, ...(local ?? [])] : [])
  const market = useMarket(ready, mints, retry)
  const { prices, live, refreshing } = market
  const walletStatus = useWalletRefresh(session, retry, update)
  const values = portfolioValues(session, prices, walletStatus)
  const { wallet, actual, walletReady } = values

  // A new tick alone must not trigger another observation.
  useEffect(() => {
    if (ready && live) update((current) => observe(current, prices, Date.now(), walletStatus))
  }, [
    ready,
    live,
    prices,
    session.holdings,
    session.pendingUSD,
    session.wallet,
    walletStatus,
    update,
  ])

  usePlanRunner({ active: ready && live, latest, update, prices, notify })

  // Keep metadata for positions and plans after leaving search.
  const tokens: Record<string, Token> = { ...known }
  for (const token of [...session.tokens, ...(wallet?.tokens ?? [])]) {
    if (!known[token.mint]) tokens[token.mint] = token
  }

  const canMirror = walletReady && actual.total > 0 && live && !refreshing
  return {
    ...market,
    ...values,
    session,
    analysis: analyze(session, prices),
    update,
    ready,
    storageError,
    walletStatus,
    tokens,
    canMirror,
    touched: hasActivity(session),
  }
}
