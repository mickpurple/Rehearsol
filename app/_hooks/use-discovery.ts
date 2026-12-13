import { useEffect, useState } from 'react'
import { request, errText } from '@/lib/request'
import type { Token } from '@/lib/tokens'

// Explore and the token picker use the same search and price feed.
export function useDiscovery(active: boolean, retry: number) {
  const [query, setQuery] = useState('')
  const [trending, setTrending] = useState(false)
  const [results, setResults] = useState<Token[]>([])
  const [message, setMessage] = useState('')

  function search(text: string, showTrending = false) {
    setQuery(text)
    setTrending(showTrending)
  }

  useEffect(() => {
    const term = query.trim()
    setResults([])
    setMessage('')
    if (!active || (!trending && term.length < 2)) return

    // Wait for a pause in typing and ignore responses to older searches.
    let cancelled = false
    setMessage('Searching Solana…')
    const timer = setTimeout(async () => {
      try {
        const items = await request<Token[]>('/api/discover?q=' + encodeURIComponent(term))
        if (cancelled) return
        setResults(items)
        setMessage('')
      } catch (error) {
        if (!cancelled) setMessage(errText(error))
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [active, query, trending, retry])

  return { query, trending, results, message, search }
}
