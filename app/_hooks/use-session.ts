import { useCallback, useEffect, useRef, useState } from 'react'
import { channelName, transactBook, type Change } from '@/lib/book-store'
import { activate, changeSession, newBook, sessionFor, type Book } from '@/lib/portfolios'
import type { Session } from '@/lib/session'

type SaveMode = 'edit' | 'select' | 'background'
export type UpdateSession = (
  change: (session: Session) => Session,
  mode?: SaveMode,
) => Promise<Session | undefined>

function failureMessage(error: unknown) {
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'Storage is full. Your change was not saved. Free up space and try again.'
  if (error instanceof Error && !(error instanceof DOMException) && error.name === 'Error')
    return error.message
  return 'Unable to save in this browser. Check your storage settings and try again.'
}

export function useSession() {
  const [book, setBook] = useState(() => newBook())
  const [localRevision, setLocalRevision] = useState(0)
  const [firstVisit, setFirstVisit] = useState(false)
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [saveError, setSaveError] = useState('')
  const channel = useRef<BroadcastChannel | null>(null)
  const selection = useRef<string | undefined>(undefined)

  // Keep each open tab on its own portfolio unless that portfolio was deleted.
  const display = useCallback((saved: Book, select = false) => {
    const visible = !select && selection.current ? activate(saved, selection.current) : saved
    selection.current = visible.activeId
    setFirstVisit(false)
    setBook(visible)
    setStorageError('')
    return visible
  }, [])

  const save = useCallback(
    async (change: Change | { initial: Session }, mode: SaveMode = 'select') => {
      try {
        const { book: saved, changed } = await transactBook(change)
        const visible = display(saved, mode === 'select')
        if (mode !== 'background') setSaveError('')
        if (changed) {
          if (mode !== 'background') setLocalRevision((count) => count + 1)
          // Only wake other tabs. A notification never carries a writable snapshot.
          try {
            if (channel.current) channel.current.postMessage('changed')
            else localStorage.setItem(channelName, String(Math.random()))
          } catch {
            // Focus and page restoration also reload the committed state.
          }
        }
        return visible
      } catch (error) {
        if (mode === 'background') setStorageError(failureMessage(error))
        else setSaveError(failureMessage(error))
      }
    },
    [display],
  )

  const update = useCallback<UpdateSession>(
    async (change, mode = 'edit') => {
      const next = await save((current) => changeSession(current, change), mode)
      if (next) return sessionFor(next)
    },
    [save],
  )

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const state = await transactBook(selection.current ? 'read' : 'open')
        if (cancelled) return
        if (state.firstVisit) {
          if (!selection.current) setFirstVisit(true)
        } else display(state.book)
        setReady(true)
      } catch {
        if (!cancelled)
          setStorageError('Unable to load saved portfolios. Check browser storage and reload.')
      }
    }
    const sync = () => {
      if (!document.hidden) void load()
    }
    const storage = (event: StorageEvent) => {
      if (event.key === channelName) sync()
    }
    try {
      channel.current = new BroadcastChannel(channelName)
      channel.current.onmessage = () => void load()
    } catch {
      // Older or restricted browsers can still receive storage events.
    }
    window.addEventListener('storage', storage)
    window.addEventListener('pageshow', sync)
    window.addEventListener('focus', sync)
    document.addEventListener('visibilitychange', sync)
    void load()
    return () => {
      cancelled = true
      channel.current?.close()
      channel.current = null
      window.removeEventListener('storage', storage)
      window.removeEventListener('pageshow', sync)
      window.removeEventListener('focus', sync)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [display])

  const dismissError = useCallback(() => setSaveError(''), [])
  return {
    book,
    firstVisit,
    localRevision,
    ready,
    storageError,
    saveError,
    dismissError,
    update,
    save,
  }
}
