import { boundary } from './wallet-history.ts'
import { valid } from './providers.ts'
import { SOL, known, type Holdings } from './tokens.ts'
import type { WalletChange } from './wallet-history.ts'

type Transaction = {
  timestamp: number
  signature: string
  feePayer: string
  fee: number
  error: unknown
  balanceChanges: { mint: string; amount: number; decimals: number }[]
}

type Page = { data: Transaction[]; pagination: { hasMore: boolean; nextCursor?: string } }
const signature = (value: unknown) =>
  typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(value)

// Wallet API amounts and fees are already decimal-adjusted. Only send net
// quantities to the browser, never signatures, counterparties or error details.
function normalize(tx: Transaction, address: string): WalletChange {
  if (
    !Array.isArray(tx.balanceChanges) ||
    tx.balanceChanges.length > 64 ||
    typeof tx.feePayer !== 'string' ||
    !valid(tx.feePayer) ||
    !Number.isFinite(tx.fee) ||
    tx.fee < 0 ||
    tx.error === undefined
  )
    throw Error()
  const fee = tx.feePayer === address ? tx.fee : 0
  const delta: Holdings = {}
  for (const change of tx.balanceChanges) {
    const { amount, decimals } = change
    const isNative =
      change.mint === 'SOL' || change.mint === 'So11111111111111111111111111111111111111111'
    const mint = isNative ? SOL : change.mint
    if (
      typeof mint !== 'string' ||
      !valid(mint) ||
      !Number.isFinite(amount) ||
      !Number.isInteger(decimals) ||
      decimals < 0 ||
      decimals > 255 ||
      (known[mint] && known[mint].decimals !== decimals)
    )
      throw Error()
    delta[mint] = (delta[mint] ?? 0) + amount
    if (!Number.isFinite(delta[mint])) throw Error()
  }
  // Failed transactions still pay the fee. Reject unexpected asset movements.
  if (
    tx.error !== null &&
    Object.entries(delta).some(([mint, amount]) => amount && (mint !== SOL || amount !== -fee))
  )
    throw Error()
  // A payer with no SOL leg still paid. When a SOL leg exists, verify
  // whether it already includes the fee against the two wallet reads.
  const separateFee = fee && tx.error === null && delta[SOL] !== undefined
  if (fee && !separateFee) delta[SOL] = -fee
  return { time: tx.timestamp * 1000, delta, fee: separateFee ? fee : undefined }
}

// Newest first. Only exhaustion or crossing the lower bound proves coverage.
// Read through the whole boundary second to detect ambiguous snapshot races.
export async function walletHistory(
  address: string,
  from: number,
  to: number,
  page: (before?: string) => Promise<Page>,
) {
  const seen = new Set<string>()
  const changes: WalletChange[] = []
  let before: string | undefined
  let previous = Date.now() + 5000
  let count = 0
  for (let i = 0; i < 3; i++) {
    const { data, pagination } = await page(before)
    if (!Array.isArray(data) || data.length > 100 || typeof pagination?.hasMore !== 'boolean')
      throw Error()
    for (const tx of data) {
      const time = tx.timestamp * 1000
      if (
        !Number.isSafeInteger(tx.timestamp) ||
        time <= 0 ||
        time > previous ||
        !signature(tx.signature) ||
        seen.has(tx.signature)
      )
        throw Error()
      previous = time
      seen.add(tx.signature)
      if (time < from - boundary) continue
      if (time > to + boundary) continue
      count += tx.balanceChanges.length
      if (count > 1200) throw Error()
      changes.push(normalize(tx, address))
    }
    if (!pagination.hasMore || previous < from - boundary) return changes.reverse()
    const cursor = pagination.nextCursor
    if (!data.length || !signature(cursor) || cursor !== data.at(-1)?.signature) throw Error()
    before = cursor
  }
  throw Error('Incomplete history')
}
