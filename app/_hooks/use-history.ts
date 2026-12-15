import { useEffect, useMemo, useState } from 'react'
import type { useSession } from './use-session'
import {
  checkpointWindow,
  recoverCheckpoints,
  historyWindow,
  loadHistory,
  withHistory,
  type Snapshot,
} from '@/lib/history'
import { claimGaps, olderGap, walletSlots, type WalletChange } from '@/lib/wallet-history'
import { selectedPractice, type Book } from '@/lib/portfolios'
import { request } from '@/lib/request'

function useVisit() {
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    const resume = () => {
      if (!document.hidden) setVisit((count) => count + 1)
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [])
  return visit
}

// Run independently of chart requests, including when live pricing is offline.
export function useCheckpointRecovery(
  book: Book,
  retry: number,
  now: number,
  save: ReturnType<typeof useSession>['save'],
) {
  const visit = useVisit()
  const key = JSON.stringify(checkpointWindow(book, now))
  useEffect(() => {
    if (!key) return
    const controller = new AbortController()
    loadHistory(JSON.parse(key), (query) => request('/api/history', query, controller.signal))
      .then((points) => {
        if (points.length && !controller.signal.aborted)
          void save((latest) => recoverCheckpoints(latest, points, Date.now()), 'background')
      })
      .catch(() => {
        // Missing observations can be retried on the next visit.
      })
    return () => controller.abort()
  }, [key, retry, save, visit])
}

// A Review visit or a newly closed gap can trigger one batch. The claim and
// final write both use the committed book, even if Review has since unmounted.
export function useWalletHistory(
  book: Book,
  slots: Snapshot[],
  enabled: boolean,
  save: ReturnType<typeof useSession>['save'],
) {
  const address = enabled ? book.wallet?.address : undefined
  const firstSlot = slots[0]?.time ?? 0
  const older = address && olderGap(book, firstSlot, Date.now()) ? firstSlot : 0
  const ends = (book.walletGaps ?? [])
    .filter((pair) => !pair.changes && slots.some((s) => s.time > pair.from && s.time < pair.to))
    .map((pair) => pair.to)
    .join(',')
  const visit = useVisit()
  useEffect(() => {
    if (!address || (!ends && !older)) return
    async function recover(address: string) {
      let claim: ReturnType<typeof claimGaps>
      const result = await save((latest) => {
        claim = claimGaps(
          latest,
          address,
          ends ? ends.split(',').map(Number) : [],
          Date.now(),
          older,
        )
        return claim?.book ?? latest
      }, 'background')
      if (!result || !claim) return
      const { query, finish } = claim
      const { changes } = await request<{ changes: WalletChange[] }>('/api/wallet/history', query)
      if (Array.isArray(changes)) await save((latest) => finish(latest, changes), 'background')
    }
    void recover(address).catch(() => {
      // Leave incomplete history blank. The claim also throttles later visits.
    })
  }, [address, ends, older, save, visit])
}

// The saved book is always the source of truth. Only decorate the view used
// for charts, so a delayed response cannot write into a reset or deleted book.
export function useHistory(book: Book, retry: number) {
  // Repairs can arrive while the tab is away without changing the saved book.
  const visit = useVisit()
  const [snapshots, setSnapshots] = useState<Snapshot[]>([])
  const key = useMemo(() => JSON.stringify(historyWindow(book)), [book])

  useEffect(() => {
    if (!key) {
      setSnapshots([])
      return
    }
    const controller = new AbortController()
    loadHistory(JSON.parse(key), (query) =>
      request('/api/history?chart=1', query, controller.signal),
    )
      .then((points) => {
        if (!controller.signal.aborted) setSnapshots(points)
      })
      .catch(() => {
        // History is optional. Live pricing and local observations remain usable.
      })
    return () => controller.abort()
  }, [key, retry, visit])

  return useMemo(
    () => ({
      slots: walletSlots(selectedPractice(book), snapshots),
      book: { ...book, portfolios: book.portfolios.map((p) => withHistory(p, snapshots)) },
    }),
    [book, snapshots],
  )
}
