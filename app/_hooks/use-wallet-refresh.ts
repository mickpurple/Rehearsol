import { useEffect, useEffectEvent, useState } from 'react'
import type { WalletStatus } from '@/lib/dashboard'
import { request } from '@/lib/request'
import { copiedMints, type Book } from '@/lib/portfolios'
import { sameWallet, type Wallet } from '@/lib/session'
import { EXTRA_MINT_LIMIT } from '@/lib/tokens'
import type { UpdateSession } from './use-session'

export async function readWallet(address: string, book: Book): Promise<Wallet> {
  // Never send a previous wallet's copied mints when switching addresses.
  const copies = copiedMints(book, address)
  const priority = copies.slice(0, EXTRA_MINT_LIMIT)
  const snapshot = await request<Omit<Wallet, 'time'>>('/api/wallet', { address, priority })
  if (snapshot.address !== address) throw Error('Unexpected wallet response.')
  // Several mirrors may exceed the RPC selection limit. Don't interpret an omission as a sale.
  const unverified = snapshot.omitted
    ? copies.slice(EXTRA_MINT_LIMIT).filter((mint) => !snapshot.holdings[mint])
    : []
  return { ...snapshot, unverified, time: Date.now() }
}

const interval = 120_000

// Older saved snapshots may have discarded quantities before checking metadata.
function dueAt(wallet: Wallet) {
  return wallet.metadataFailed === undefined ? 0 : wallet.time + interval
}

export function useWalletRefresh(book: Book, retry: number, update: UpdateSession): WalletStatus {
  const { wallet } = book
  const address = wallet?.address
  const [attempt, setAttempt] = useState<{ wallet: Wallet; status: WalletStatus }>()
  const currentSession = useEffectEvent(() => book)

  useEffect(() => {
    if (!address) return
    let cancelled = false
    let pending = false
    let timer: ReturnType<typeof setTimeout>
    const reload = async () => {
      const current = currentSession()
      const previous = current.wallet
      if (pending || !previous || previous.address !== address) return
      clearTimeout(timer)
      pending = true
      setAttempt({ wallet: previous, status: 'refreshing' })
      try {
        const snapshot = await readWallet(address, current)
        if (cancelled) return
        // A different wallet may have been selected while the request was in flight.
        const saved = await update(
          (session) =>
            !cancelled && sameWallet(session.wallet, previous)
              ? { ...session, wallet: snapshot }
              : session,
          'background',
        )
        if (!cancelled) setAttempt(saved ? undefined : { wallet: previous, status: 'failed' })
      } catch {
        if (!cancelled) setAttempt({ wallet: previous, status: 'failed' })
      } finally {
        pending = false
        if (!cancelled) timer = setTimeout(reload, interval)
      }
    }
    const refreshIfDue = () => {
      const snapshot = currentSession().wallet
      if (snapshot && !document.hidden && dueAt(snapshot) <= Date.now()) reload()
    }
    const initial = currentSession().wallet
    if (!initial) return
    if (retry > 0 || dueAt(initial) <= Date.now()) reload()
    else timer = setTimeout(reload, dueAt(initial) - Date.now())
    document.addEventListener('visibilitychange', refreshIfDue)
    return () => {
      cancelled = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refreshIfDue)
    }
  }, [address, retry, update])

  if (wallet && attempt && sameWallet(attempt.wallet, wallet)) return attempt.status
  return wallet && dueAt(wallet) <= Date.now() ? 'refreshing' : 'ready'
}
