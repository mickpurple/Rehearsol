import { error, jsonBody, read, valid } from '@/lib/providers'
import { tokenData } from '@/lib/market'
import { EXTRA_MINT_LIMIT, selectWalletHoldings, walletBalances } from '@/lib/wallet'

const programs = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]
async function rpc(method: string, params: unknown[]) {
  const response = await read(
    'rpc',
    process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    },
    6000,
  )
  if (response.error || !response.result) throw Error()
  return response.result.value
}
export async function POST(req: Request) {
  const body = await jsonBody(req, 1024)
  if (body instanceof Response) return body
  try {
    const { address, priority = [] } = body
    if (typeof address !== 'string' || !valid(address))
      return error('Enter a valid public Solana address.', 400)
    if (
      !Array.isArray(priority) ||
      priority.length > EXTRA_MINT_LIMIT ||
      !priority.every((mint) => typeof mint === 'string' && valid(mint))
    )
      return error('Invalid wallet token list.', 400)
    const [native, ...accounts] = await Promise.all([
      rpc('getBalance', [address, { commitment: 'confirmed' }]),
      ...programs.map((programId) =>
        rpc('getTokenAccountsByOwner', [
          address,
          { programId },
          { encoding: 'jsonParsed', commitment: 'confirmed' },
        ]),
      ),
    ])
    const all = walletBalances(native, accounts)
    // A failed metadata lookup must never erase a reported quantity.
    const { extra, holdings, omitted } = selectWalletHoldings(all, priority)
    const tokens = await tokenData(extra).catch(() => null)
    return Response.json(
      { address, holdings, tokens: tokens ?? [], omitted, metadataFailed: tokens === null },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (cause) {
    return error('Solana could not refresh this wallet. Check the address and retry.', 503, cause)
  }
}
