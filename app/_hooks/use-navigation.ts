import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Trade } from '@/lib/trades'
import type { Token } from '@/lib/tokens'
import { useDiscovery } from './use-discovery'

export const tabs = ['Home', 'Explore', 'Compare'] as const
export type Tab = (typeof tabs)[number]

export const comparisons = ['Portfolio', 'Trades', 'Wallet'] as const
type Comparison = (typeof comparisons)[number]

export type Modal =
  | { kind: 'settings' | 'wallet' | 'analysis' | 'held' }
  | { kind: 'picker' | 'switcher' | 'create' | 'manage' | 'choose' | 'benchmark' }
  | { kind: 'edit' | 'delete'; id: string }
  | { kind: 'balance'; id: string }
  | { kind: 'mirror'; name?: string }
  | { kind: 'trade'; token: Token; trade: Trade }
  | { kind: 'buy' | 'sell'; token: Token }

export type Navigation = ReturnType<typeof useNavigation>

export function useNavigation() {
  const [tab, setTab] = useState<Tab>('Home')
  const [comparison, setComparison] = useState<Comparison>('Portfolio')
  const [benchmarkId, setBenchmarkId] = useState<string>()
  const [tradePage, setTradePage] = useState(0)
  const [real, setReal] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [detail, setDetail] = useState<Token>()
  const listPosition = useRef<number | null>(null)
  const [modal, open] = useState<Modal | null>(null)
  const [notice, notify] = useState<string | Extract<Modal, { kind: 'trade' }>>('')
  const [retry, setRetry] = useState(0)
  const discovery = useDiscovery(tab === 'Explore' || modal?.kind === 'picker', retry)

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(''), 3600)
    return () => clearTimeout(timer)
  }, [notice])

  // Wait for the original list to be back in the DOM before restoring its position.
  useLayoutEffect(() => {
    if (detail || listPosition.current === null) return
    window.scrollTo(0, listPosition.current)
    listPosition.current = null
  }, [detail])

  // A tab change clears temporary views.
  function go(destination: Tab, walletMode = real, view?: Comparison) {
    listPosition.current = null
    setTab(destination)
    setReal(destination !== 'Explore' && walletMode)
    if (destination === 'Compare') {
      setComparison(view ?? (walletMode ? 'Wallet' : 'Portfolio'))
      setTradePage(0)
    }
    setDetail(undefined)
    open(null)
    discovery.search('')
    notify('')
    window.scrollTo(0, 0)
  }

  function select(token: Token) {
    if (!detail) listPosition.current = window.scrollY
    setDetail(token)
    open(null)
    window.scrollTo(0, 0)
  }

  function compare(view: Comparison) {
    go('Compare', view === 'Wallet', view)
  }

  function pick() {
    discovery.search('')
    open({ kind: 'picker' })
  }

  return {
    tab,
    go,
    compare,
    comparison,
    benchmarkId,
    setBenchmarkId,
    tradePage,
    setTradePage,
    real,
    hidden,
    toggleHidden: () => setHidden(!hidden),
    detail,
    select,
    back: () => setDetail(undefined),
    modal,
    open,
    close: () => open(null),
    pick,
    discovery,
    notice,
    notify,
    retry,
    refresh: () => setRetry((count) => count + 1),
  }
}
