import { useCallback, useEffect, useRef, useState } from 'react'
import { fresh, type Session } from '@/lib/session'

const storageKey = 'rehearsol.v1'
export type UpdateSession = (change: (session: Session) => Session) => void

export function useSession() {
  const [session, setSession] = useState(() => fresh())
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const latest = useRef(session)

  // A plan quote can arrive between two renders. Always use the latest balance.
  const update = useCallback<UpdateSession>((change) => {
    const next = change(latest.current)
    if (next === latest.current) return
    latest.current = next
    setSession(next)
  }, [])

  useEffect(() => {
    function restore(raw: string | null) {
      if (!raw) return
      try {
        const saved: Session = JSON.parse(raw)
        update(() => saved)
      } catch {
        setStorageError(true)
      }
    }

    try {
      restore(localStorage.getItem(storageKey))
    } catch {
      setStorageError(true)
    }
    setReady(true)

    // Pick up practice changes saved by another tab.
    function sync(event: StorageEvent) {
      if (event.key === storageKey) restore(event.newValue)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [update])

  useEffect(() => {
    // Never overwrite a saved portfolio with the initial empty state.
    if (!ready) return
    try {
      const encoded = JSON.stringify(session)
      if (localStorage.getItem(storageKey) !== encoded) localStorage.setItem(storageKey, encoded)
    } catch {
      setStorageError(true)
    }
  }, [session, ready])

  return { session, ready, storageError, update, latest }
}
