import type { Topic } from './mentor.ts'
import { known, type Price, type Token, type Prices } from './tokens.ts'
import type { Session } from './session.ts'

export type Sort = 'default' | 'gains' | 'losses' | 'volume' | 'liquidity'

export function toggleWatch(session: Session, token: Token): Session {
  const list = session.watchlist ?? []
  const watchlist = list.some((item) => item.mint === token.mint)
    ? list.filter((item) => item.mint !== token.mint)
    : [token, ...list]
  return { ...session, watchlist }
}

export function remember(session: Session, token: Token): Session {
  const others = (session.recent ?? []).filter((item) => item.mint !== token.mint)
  return { ...session, recent: [token, ...others].slice(0, 5) }
}

export function sortTokens(tokens: Token[], prices: Prices, sort: Sort) {
  if (sort === 'default') return tokens
  const field = sort === 'gains' || sort === 'losses' ? 'change' : sort
  return [...tokens].sort((a, b) => {
    const left = prices[a.mint]?.[field]
    const right = prices[b.mint]?.[field]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    return sort === 'losses' ? left - right : right - left
  })
}

// App display thresholds. Absence of a flag is never a token endorsement.
export const dailyMove = 20

export function marketRisks(token: Token, price?: Price, now = Date.now()) {
  const notes: { topic: Topic; text: string }[] = []
  const add = (topic: Topic, text: string) => notes.push({ topic, text })
  if (!price) add('missing', 'No market price available.')
  else {
    if (price.liquidity != null && price.liquidity < 100_000)
      add('liquidity', 'Liquidity below $100k. A trade could move the price significantly.')
    if (price.volume != null && price.volume < 10_000)
      add('volume', 'Under $10k traded in 24h. Finding a buyer may be harder.')
    if (price.change != null && Math.abs(price.change) >= dailyMove)
      add('movement', 'Price moved at least 20% in 24h.')
    const missing = [
      price.liquidity == null && 'liquidity',
      price.volume == null && '24h volume',
      price.change == null && '24h change',
    ].filter(Boolean)
    if (missing.length) add('missing', 'Missing market data for ' + missing.join(', ') + '.')
  }
  if (token.newPoolSeenAt && now - token.newPoolSeenAt < 86_400_000)
    add('pool', 'This token appeared in New pools within the last day.')
  if (!known[token.mint]) add('mint', 'Check the mint address. Tokens can share names and symbols.')
  return notes
}

export function riskNotes(token: Token, price?: Price) {
  return marketRisks(token, price).map(({ text }) => text)
}
