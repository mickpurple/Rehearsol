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
import type { Book } from '@/lib/portfolios'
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
      ...book,
      portfolios: book.portfolios.map((p) => withHistory(p, snapshots)),
    }),
    [book, snapshots],
  )
}
