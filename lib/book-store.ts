import type { Session } from './session.ts'
import { newBook, restoreBook, type Book } from './portfolios.ts'

export type Change = (book: Book) => Book
export const channelName = 'rehearsol.portfolios'
const storeName = 'books'
const key = 'rehearsol.v2'
const legacy = 'rehearsol.v1'
let connection: Promise<IDBDatabase> | undefined

function openDatabase() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('rehearsol', 1)
      request.onupgradeneeded = () => request.result.createObjectStore(storeName)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        db.onclose = db.onversionchange = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
    }).catch((error) => {
      connection = undefined
      throw error
    })
  }
  return connection
}

// IndexedDB serializes read/write transactions on this store across tabs.
// The change must be synchronous. Wait for commit before updating the UI.
export async function transactBook(action: Change | { initial: Session } | 'open' | 'read') {
  const db = await openDatabase()
  return new Promise<{ book: Book; changed: boolean; firstVisit: boolean }>((resolve, reject) => {
    const transaction =
      action === 'read'
        ? db.transaction(storeName, 'readonly')
        : db.transaction(storeName, 'readwrite', { durability: 'strict' })
    const store = transaction.objectStore(storeName)
    const request = store.get(key)
    let book: Book
    let changed = false
    let firstVisit = false
    let migrated: string | null = null
    let failure: unknown
    transaction.onabort = () => reject(failure ?? transaction.error)
    transaction.oncomplete = () => {
      if (migrated !== null) {
        // Never remove the last usable copy on an aborted migration.
        try {
          if (localStorage.getItem(key) === migrated) localStorage.removeItem(key)
          if (localStorage.getItem(legacy) === migrated) localStorage.removeItem(legacy)
        } catch {
          // The committed browser database is already authoritative.
        }
      }
      resolve({ book, changed, firstVisit })
    }
    request.onsuccess = () => {
      try {
        if (request.result === undefined) {
          if (action !== 'open' && typeof action !== 'object')
            throw Error('Saved portfolios unavailable. Reload to continue.')
          migrated = localStorage.getItem(key) ?? localStorage.getItem(legacy)
          // Leave storage empty until setup commits. A competing setup sees the winner below.
          if (migrated !== null) book = restoreBook(migrated)
          else if (typeof action === 'object')
            book = { ...newBook(action.initial), firstTradePrompt: true }
          else {
            firstVisit = true
            book = newBook()
          }
          changed = !firstVisit
        } else {
          const latest = restoreBook(request.result)
          book = typeof action === 'function' ? action(latest) : latest
          changed = book !== latest
        }
        if (changed) store.put(JSON.stringify(book), key)
      } catch (error) {
        failure = error
        transaction.abort()
      }
    }
  })
}
