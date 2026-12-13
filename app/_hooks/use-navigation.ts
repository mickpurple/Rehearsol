import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Token } from '@/lib/tokens'
import { useDiscovery } from './use-discovery'

export const tabs = ['Home', 'Explore', 'Plans', 'Compare'] as const
export type Tab = (typeof tabs)[number]

// Only trade and plan dialogs need a selected token.
export type Modal =
  | { kind: 'settings' | 'wallet' | 'mirror' | 'balance' | 'history' | 'analysis' }
  | { kind: 'picker'; purpose: 'buy' | 'plan' }
  | { kind: 'buy' | 'sell' | 'plan'; token: Token }

export type Navigation = ReturnType<typeof useNavigation>

export function useNavigation() {
  const [tab, setTab] = useState<Tab>('Home')
  const [real, setReal] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [detail, setDetail] = useState<Token>()
  const listPosition = useRef<number | null>(null)
  const [modal, open] = useState<Modal | null>(null)
  const [notice, notify] = useState('')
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

  // A tab change clears temporary views. Plans always use practice funds.
  function go(destination: Tab, walletMode = real) {
    listPosition.current = null
    setTab(destination)
    setReal(destination === 'Plans' ? false : walletMode)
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

  function pick(purpose: 'buy' | 'plan') {
    discovery.search('')
    open({ kind: 'picker', purpose })
  }

  return {
    tab,
    go,
    real,
    setReal,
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
