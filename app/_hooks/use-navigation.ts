import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Trade } from '@/lib/trades'
import type { Token } from '@/lib/tokens'
import { useDiscovery } from './use-discovery'

export const tabs = ['Home', 'Explore', 'Review'] as const
export type Tab = (typeof tabs)[number]

// The default follows the active practice: its linked wallet, otherwise holding.
type Benchmark = 'held' | { peerId: string }

export type Modal =
  | { kind: 'settings' | 'wallet' | 'analysis' | 'held' }
  | { kind: 'picker' | 'switcher' | 'create' | 'manage' | 'choose' | 'benchmark' }
  | { kind: 'copies' }
  | { kind: 'holdings'; id?: string }
  | { kind: 'edit' | 'delete'; id: string }
  | { kind: 'balance'; id: string }
  | { kind: 'mirror'; name?: string }
  | { kind: 'trade'; token: Token; trade: Trade }
  | { kind: 'buy' | 'sell'; token: Token }

export type Navigation = ReturnType<typeof useNavigation>

export function useNavigation() {
  const [tab, setTab] = useState<Tab>('Home')
  const [benchmark, setBenchmark] = useState<Benchmark>()
  const [tradePage, setTradePage] = useState<number>()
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
    const timer = setTimeout(() => notify(''), typeof notice === 'string' ? 3600 : 10000)
    return () => clearTimeout(timer)
  }, [notice])

  // Wait for the original list to be back in the DOM before restoring its position.
  useLayoutEffect(() => {
    if (detail || listPosition.current === null) return
    window.scrollTo(0, listPosition.current)
    listPosition.current = null
  }, [detail])

  // A tab change clears temporary views.
  function go(destination: Tab, walletMode = real) {
    listPosition.current = null
    setTab(destination)
    setReal(destination === 'Home' && walletMode)
    if (destination !== 'Review') setBenchmark(undefined)
    setTradePage(undefined)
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

  function showHistory() {
    go('Review')
    setTradePage(0)
  }

  function pick() {
    discovery.search('')
    open({ kind: 'picker' })
  }

  return {
    tab,
    go,
    showHistory,
    benchmark,
    setBenchmark,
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
