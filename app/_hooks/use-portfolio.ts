import { useEffect } from 'react'
import { analyze } from '@/lib/analysis'
import type { useDiscovery } from './use-discovery'
import { hasActivity, marketMints, portfolioValues } from '@/lib/dashboard'
import { currentPrices } from '@/lib/portfolio'
import { known, USD, type Token } from '@/lib/tokens'
import { observeBook, sessionFor, selectedPractice } from '@/lib/portfolios'
import { trackingMints } from '@/lib/history'
import { useCheckpointRecovery, useHistory } from './use-history'
import { useMarket } from './use-market'
import { tradeWindow } from '@/lib/trades'
import { useSession } from './use-session'
import { useWalletRefresh } from './use-wallet-refresh'

export type Portfolio = ReturnType<typeof usePortfolio>

export function usePortfolio(
  selected: Token | undefined,
  discovery: ReturnType<typeof useDiscovery>,
  retry: number,
  tradePage?: number,
) {
  const {
    ready,
    firstVisit,
    storageError,
    saveError,
    dismissError,
    book: saved,
    localRevision,
    update,
    save,
  } = useSession()
  const { book, slots } = useHistory(saved, retry)
  const current = selectedPractice(book)
  const session = sessionFor(book, current)
  const peers = book.portfolios.filter((p) => p !== current)
  const { active, category, results } = discovery
  const local = category === 'watchlist' ? session.watchlist : session.recent
  const history = tradeWindow(session.trades, tradePage ?? 0)
  const visibleTrades = tradePage === undefined ? session.trades.slice(0, 3) : history.trades
  const mints = marketMints(
    session,
    selected,
    active ? [...results, ...(local ?? [])] : [],
    visibleTrades,
    Date.now(),
    peers,
  )
  const market = useMarket(ready && !firstVisit, mints, retry, trackingMints(saved).join(','))
  useCheckpointRecovery(saved, retry, market.now, save)
  const { prices, live, refreshing } = market
  const walletStatus = useWalletRefresh(book, retry, update)
  const values = portfolioValues(session, prices, walletStatus)
  const { wallet, actual, walletReady } = values

  // Apply marks to the latest saved holdings. Never write back a stale tab snapshot.
  useEffect(() => {
    if (!ready || firstVisit || !live) return
    void save((latest) => {
      const now = Date.now()
      const marks = currentPrices(prices, now)
      return marks[USD] ? observeBook(latest, marks, now, walletStatus) : latest
    }, 'background')
  }, [ready, firstVisit, live, prices, localRevision, walletStatus, save])

  // Retain metadata for closed positions after leaving search.
  const tokens: Record<string, Token> = { ...known }
  for (const token of [
    ...peers.flatMap((p) => p.tokens),
    ...(wallet?.tokens ?? []),
    ...session.tokens,
  ]) {
    if (!known[token.mint]) tokens[token.mint] = token
  }

  const canMirror = walletReady && actual.total > 0 && live && !refreshing
  return {
    ...market,
    ...values,
    book,
    walletSlots: slots,
    save,
    current,
    peers,
    history,
    session,
    analysis: analyze(session, prices),
    update,
    ready,
    firstVisit,
    storageError,
    saveError,
    dismissError,
    walletStatus,
    tokens,
    canMirror,
    touched: hasActivity(session),
  }
}
