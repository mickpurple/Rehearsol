import { tokenRanges, type TokenRange, type TokenSeries } from '@/lib/token-chart'
import { useEffect, useMemo, useRef, useState } from 'react'
import { currentPrices } from '@/lib/portfolio'
import { request } from '@/lib/request'
import { USD, type Prices } from '@/lib/tokens'

export function useMarket(ready: boolean, mints: string, retry: number, track: string) {
  const [now, setNow] = useState(Date.now)
  const registered = useRef({ track: '', until: 0 })
  const [marks, setPrices] = useState<Prices>({})
  const [offline, setOffline] = useState(false)
  const [refreshing, setRefreshing] = useState(true)

  // Prices can go stale even when no new response arrives.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    async function reload() {
      setRefreshing(true)
      try {
        // Searching or switching tabs should not renew the same token list.
        const renew =
          track && (registered.current.track !== track || Date.now() >= registered.current.until)
        const tokens = renew ? track.split(',') : undefined
        const data = await request<Prices>(
          '/api/market?mints=' + mints,
          tokens ? { track: tokens } : undefined,
          controller.signal,
        )
        if (controller.signal.aborted) return
        if (tokens?.every((mint) => data[mint]))
          registered.current = { track, until: Date.now() + 3_600_000 }
        setPrices(data)
        setOffline(false)
        setNow(Date.now())
      } catch {
        if (!controller.signal.aborted) setOffline(true)
      } finally {
        if (!controller.signal.aborted) setRefreshing(false)
      }
    }
    reload()
    const timer = setInterval(reload, 65_000)
    return () => {
      // Ignore a late response for a previous set of tokens.
      controller.abort()
      clearInterval(timer)
    }
  }, [ready, mints, retry, track])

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

// Keep completed and in-flight requests together so quick range switches
// don't repeat a fetch. Only the selected token range schedules a refresh.
const tokenCharts = new Map<string, { until: number; data: Promise<TokenSeries> }>()

export function useTokenChart(mint: string, range: TokenRange, retry: number) {
  const key = '/api/chart?mint=' + mint + '&range=' + range
  const [chart, setChart] = useState<{ key: string; series: TokenSeries | null }>()
  useEffect(() => {
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    function load() {
      const now = Date.now()
      const ttl = tokenRanges[range].ttl * 1000
      let item = tokenCharts.get(key)
      if (!item || item.until <= now) {
        if (tokenCharts.size >= 32) tokenCharts.delete(tokenCharts.keys().next().value!)
        setChart((previous) => (previous?.series === null ? undefined : previous))
        item = { until: now + ttl, data: request<TokenSeries>(key) }
        tokenCharts.set(key, item)
      }
      const { data, until } = item
      data
        .then((series) => {
          if (!cancelled) setChart({ key, series })
        })
        .catch(() => {
          if (tokenCharts.get(key)?.data === data) tokenCharts.delete(key)
          if (!cancelled) setChart({ key, series: null })
        })
      timer = setTimeout(load, until - now)
    }
    load()
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [key, range, retry])
  return chart?.key === key ? chart.series : undefined
}
