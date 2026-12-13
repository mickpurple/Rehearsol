import { valid } from './providers.ts'
import { known, SOL, type Holdings } from './tokens.ts'

export const EXTRA_MINT_LIMIT = 12

type TokenAccount = {
  account: {
    data: { parsed: { info: { mint: string; tokenAmount: { uiAmountString: string } } } }
  }
}

// Reject malformed RPC results instead of turning unreadable accounts into sales.
export function walletBalances(native: number, accounts: TokenAccount[][]): Holdings {
  if (!Number.isFinite(native) || native < 0 || !accounts.every(Array.isArray)) throw Error()
  const all: Holdings = {}
  if (native > 0) all[SOL] = native / 1e9
  for (const account of accounts.flat()) {
    const { mint, tokenAmount } = account.account.data.parsed.info
    const quantity = Number(tokenAmount.uiAmountString)
    if (
      !valid(mint) ||
      !tokenAmount.uiAmountString ||
      !Number.isFinite(quantity) ||
      quantity < 0
    )
      throw Error()
    if (quantity > 0) all[mint] = (all[mint] || 0) + quantity
  }
  return all
}

// Only request metadata for positive balances returned by RPC. A sold mint
// must disappear even if the practice portfolio still holds it.
export function selectWalletHoldings(all: Holdings, priority: string[]) {
  const mints = Object.keys(all)
  const extra = [...new Set([...priority, ...mints])]
    .filter((mint) => !known[mint] && all[mint] > 0)
    .slice(0, EXTRA_MINT_LIMIT)
  const holdings = Object.fromEntries(
    Object.entries(all).filter(([mint]) => known[mint] || extra.includes(mint)),
  )
  return { extra, holdings, omitted: mints.length - Object.keys(holdings).length }
}
