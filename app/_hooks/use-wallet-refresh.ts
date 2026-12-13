import { useEffect, useEffectEvent, useState } from 'react'
import type { WalletStatus } from '@/lib/dashboard'
import { request } from '@/lib/request'
import type { Session, Wallet } from '@/lib/session'
import { known } from '@/lib/tokens'
import type { UpdateSession } from './use-session'

export async function readWallet(address: string, session: Session): Promise<Wallet> {
  // Never send a previous wallet's copied mints when switching addresses.
  const priority =
    session.mirror === address ? session.copied?.filter((mint) => !known[mint]) : undefined
  const snapshot = await request<Omit<Wallet, 'time'>>('/api/wallet', { address, priority })
  return { ...snapshot, time: Date.now() }
}

const interval = 120_000

// Older saved snapshots may have discarded quantities before checking metadata.
function dueAt(wallet: Wallet) {
  return wallet.metadataFailed === undefined ? 0 : wallet.time + interval
}

export function useWalletRefresh(
  session: Session,
  retry: number,
  update: UpdateSession,
): WalletStatus {
  const { wallet } = session
  const address = wallet?.address
  const [attempt, setAttempt] = useState<{ wallet: Wallet; status: WalletStatus }>()
  const currentSession = useEffectEvent(() => session)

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
        update((session) =>
          session.wallet === previous ? { ...session, wallet: snapshot } : session,
        )
        setAttempt(undefined)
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

  if (wallet && attempt?.wallet === wallet) return attempt.status
  return wallet && dueAt(wallet) <= Date.now() ? 'refreshing' : 'ready'
}
