import { error, read, valid } from '@/lib/providers'
import { tokenData } from '@/lib/market'
import { SOL, known, type Holdings } from '@/lib/tokens'

const programs = [
  'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
  'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
]
async function rpc(method: string, params: unknown[]) {
  const response = await read(process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  if (response.error || !response.result) throw Error()
  return response.result.value
}
export async function POST(req: Request) {
  try {
    const { address } = await req.json()
    if (typeof address !== 'string' || !valid(address))
      return error('Enter a valid public Solana address.', 400)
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
    const all: Holdings = {}
    if (native > 0) all[SOL] = native / 1e9
    for (const a of accounts.flat()) {
      const info = a.account.data.parsed?.info
      const qty = Number(info?.tokenAmount?.uiAmountString)
      if (qty > 0 && valid(info.mint)) all[info.mint] = (all[info.mint] || 0) + qty
    }
    const extra = Object.keys(all)
      .filter((m) => !known[m])
      .slice(0, 12)
    const tokens = await tokenData(extra).catch(() => [])
    const holdings = Object.fromEntries(
      Object.entries(all).filter(([m]) => known[m] || tokens.some((t) => t.mint === m)),
    )
    return Response.json(
      {
        address,
        holdings,
        tokens,
        omitted: Object.keys(all).length - Object.keys(holdings).length,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch {
    return error('Solana could not refresh this wallet. Check the address and retry.')
  }
}
