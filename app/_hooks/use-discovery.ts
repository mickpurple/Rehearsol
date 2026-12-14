import { useEffect, useState } from 'react'
import type { Sort } from '@/lib/discovery'
import { request, errText } from '@/lib/request'
import type { Token } from '@/lib/tokens'

type Category = 'popular' | 'trending' | 'new' | 'watchlist'

// Explore and the token picker use the same search and price feed.
export function useDiscovery(active: boolean, retry: number) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<Category>('popular')
  const [sort, setSort] = useState<Sort>('default')
  const [results, setResults] = useState<Token[]>([])
  const [message, setMessage] = useState('')

  function search(text: string, next: Category = 'popular') {
    setQuery(text)
    setCategory(next)
    if (text !== query || category !== next) {
      setResults([])
      setMessage('')
    }
    if (!text) setSort('default')
  }

  useEffect(() => {
    const term = query.trim()
    setResults([])
    setMessage('')
    if (!active || category === 'watchlist' || (category === 'popular' && term.length < 2)) return

    // Wait for a pause in typing and ignore responses to older searches.
    let cancelled = false
    setMessage('Searching Solana…')
    const timer = setTimeout(async () => {
      try {
        const params = category === 'new' ? 'category=new' : 'q=' + encodeURIComponent(term)
        const items = await request<Token[]>('/api/discover?' + params)
        if (cancelled) return
        // A new pool can contain a long-established token.
        setResults(
          category === 'new'
            ? items.map((token) => ({ ...token, newPoolSeenAt: Date.now() }))
            : items,
        )
        setMessage('')
      } catch (error) {
        if (!cancelled) setMessage(errText(error))
      }
    }, 400)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [active, query, category, retry])

  return { active, query, category, sort, setSort, results, message, search }
}
