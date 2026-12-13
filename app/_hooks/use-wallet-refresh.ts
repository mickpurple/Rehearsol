import { useEffect, useEffectEvent, useState } from 'react'
import { request } from '@/lib/request'
import type { Wallet } from '@/lib/session'
import type { UpdateSession } from './use-session'

export async function readWallet(address: string): Promise<Wallet> {
  const snapshot = await request<Omit<Wallet, 'time'>>('/api/wallet', { address })
  return { ...snapshot, time: Date.now() }
}

export function useWalletRefresh(wallet: Wallet | undefined, retry: number, update: UpdateSession) {
  const address = wallet?.address
  const [failedSnapshot, setFailedSnapshot] = useState<Wallet>()
  // Check the snapshot age without restarting the interval after each success.
  const currentWallet = useEffectEvent(() => wallet)

  useEffect(() => {
    const initial = currentWallet()
    if (!address || !initial) {
      setFailedSnapshot(undefined)
      return
    }
    let cancelled = false
    const reload = async () => {
      const previous = currentWallet()
      try {
        const snapshot = await readWallet(address)
        if (cancelled) return
        // A different wallet may have been selected while the request was in flight.
        update((session) =>
          session.wallet === previous ? { ...session, wallet: snapshot } : session,
        )
        setFailedSnapshot(undefined)
      } catch {
        if (!cancelled) setFailedSnapshot(previous)
      }
    }
    if (Date.now() - initial.time > 90_000 || retry > 0) reload()
    const timer = setInterval(reload, 120_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [address, retry, update])

  return !!wallet && failedSnapshot === wallet
}
