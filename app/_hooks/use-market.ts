import { useEffect, useMemo, useState } from 'react'
import { currentPrices } from '@/lib/portfolio'
import { request } from '@/lib/request'
import { USD, type Prices } from '@/lib/tokens'

export function useMarket(ready: boolean, mints: string, retry: number) {
  const [now, setNow] = useState(Date.now)
  const [marks, setPrices] = useState<Prices>({})
  const [offline, setOffline] = useState(false)
  const [refreshing, setRefreshing] = useState(false)

  // Prices can go stale even when no new response arrives.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!ready) return
    let cancelled = false
    async function reload() {
      setRefreshing(true)
      try {
        const data = await request<Prices>('/api/market?mints=' + mints)
        if (cancelled) return
        setPrices(data)
        setOffline(false)
        setNow(Date.now())
      } catch {
        if (!cancelled) setOffline(true)
      } finally {
        if (!cancelled) setRefreshing(false)
      }
    }
    reload()
    const timer = setInterval(reload, 65_000)
    return () => {
      // Ignore a late response for a previous set of tokens.
      cancelled = true
      clearInterval(timer)
    }
  }, [ready, mints, retry])

  const prices = useMemo(() => currentPrices(marks, now), [marks, now])
  const live = !!prices[USD] && !offline
  return { now, prices, offline, refreshing, live }
}

export function useChart(mint: string | undefined, retry: number) {
  const [chart, setChart] = useState<{ mint: string; data: number[] }>()
  useEffect(() => {
    if (!mint) return
    let cancelled = false
    const reload = async () => {
      const data = await request<number[]>('/api/chart?mint=' + mint).catch(() => [])
      if (!cancelled) setChart({ mint, data })
    }
    reload()
    const timer = setInterval(reload, 300_000)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [mint, retry])

  // Undefined means loading. An empty array means the chart is unavailable.
  return chart && chart.mint === mint ? chart.data : undefined
}
