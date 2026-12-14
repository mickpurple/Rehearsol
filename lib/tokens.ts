export const EXTRA_MINT_LIMIT = 12
export type Token = {
  mint: string
  symbol: string
  name: string
  decimals: number
  newPoolSeenAt?: number
  image?: string
  id?: string
}
export const SOL = 'So11111111111111111111111111111111111111112'
export const USD = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'
export const core: Token[] = [
  { symbol: 'SOL', name: 'Solana', decimals: 9, mint: SOL, id: 'solana' },
  {
    symbol: 'JUP',
    name: 'Jupiter',
    decimals: 6,
    mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
    id: 'jupiter-exchange-solana',
  },
  {
    symbol: 'BONK',
    name: 'Bonk',
    decimals: 5,
    mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263',
    id: 'bonk',
  },
  {
    symbol: 'JTO',
    name: 'Jito',
    decimals: 9,
    mint: 'jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL',
    id: 'jito-governance-token',
  },
  {
    symbol: 'PYTH',
    name: 'Pyth Network',
    decimals: 6,
    mint: 'HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3',
    id: 'pyth-network',
  },
  { symbol: 'USDC', name: 'USD Coin', decimals: 6, mint: USD, id: 'usd-coin' },
]
export const known = Object.fromEntries(core.map((t) => [t.mint, t])) as Record<string, Token>
export type Price = {
  usd: number
  change: number | null
  time: number
  source: string
  liquidity?: number
  volume?: number
}
export type Prices = Record<string, Price>
export type Holdings = Record<string, number>
export type Quote = {
  input: string
  output: string
  amount: number
  received: number
  time: number
}
