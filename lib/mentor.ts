import { reasons, type Reason } from './journal.ts'

// These explanations are always available, including while a quote is counting down.
export const lessons = {
  drawdown: [
    'This measures the biggest fall from an earlier high during the same period. A portfolio can finish ahead after a bigger fall.',
    'How would you feel about the drops along the way to that result?',
  ],
  exposure: [
    'A token’s weight tells you how strongly a price move would affect each portfolio. Today’s mix alone cannot explain earlier returns.',
    'Which portfolio would you expect to change more if this token moved?',
  ],
  returns: [
    'Percentage returns compare portfolios of different sizes over the same period. Similar holdings today can hide differences in timing.',
    'What did you do differently during the time both portfolios were tracked?',
  ],
  concentration: [
    'Larger positions have more influence on your practice balance. This share includes any tokens you already own.',
    'Is that how much of your balance you meant to put in this token?',
  ],
  liquidity: [
    'Liquidity describes the funds available for swaps. A large order in a small pool can move the price.',
    'How might the size of your order affect the quote?',
  ],
  volume: [
    'Volume measures recent trading activity. Low activity can make the last price less representative of a new trade.',
    'What would you want to check about the available quote?',
  ],
  movement: [
    'The daily change describes a past move. It tells you little about the next move.',
    'What drew your attention to this token besides the price change?',
  ],
  missing: [
    'Some market data is missing. An unknown value is different from a measured zero.',
    'Which missing detail would help you understand the trade?',
  ],
  mint: [
    'The mint address identifies a token on Solana. Different tokens can use the same logo, name or symbol.',
    'Does the mint match the token you had in mind?',
  ],
  pool: [
    'A new pool can trade a token that has been around for much longer. The listing describes the pool’s history.',
    'How much do you know about trading activity in this pool?',
  ],
  quote: [
    'This compares the quoted amounts at current market prices. Timing, the route and liquidity can all affect the gap.',
    'How does the amount you would receive compare with your expectation?',
  ],
  repeated: [
    'Adding to a position changes its average cost and how strongly that token affects the portfolio.',
    'Has your reason for adding to this position changed?',
  ],
  impact: [
    'The comparison keeps your original quantities fixed and values them today. It includes the effect of sales and ignores later wallet transfers.',
    'Which decision explains the biggest change from your starting holdings?',
  ],
  profit: [
    'Realized gains and losses come from sales. The rest depends on the current price of what you still own.',
    'How much of your result is still tied to the market?',
  ],
  allocation: [
    'This is the share of your current practice balance in a single token. A price move here has a larger effect than the same percentage move in a smaller position.',
    'Is this the mix you had in mind?',
  ],
  sale: [
    'Realized profit uses your average cost at the sale. The holding comparison asks what the original tokens would be worth today. These results can point in different directions.',
    'What did you want this sale to accomplish at the time?',
  ],
  purchase: [
    'The comparison tracks the original tokens against the USDC you spent, even if you later sold some of them.',
    'What would help you decide whether your original idea held up?',
  ],
  pattern: [
    'This is a small sample of your own practice buys. Missed observations are excluded and the pattern cannot predict future results.',
    'What did you notice about these entries when you made them?',
  ],
} as const

export type Topic = keyof typeof lessons
export type MentorContext = {
  topic: Topic
  side?: 'buy' | 'sell'
  reason?: Reason
  outcome?: 'ahead' | 'behind' | 'even'
}
export type Insight = { summary: string; context: MentorContext; details?: string[] }
export type Reflection = { explanation: string; question: string }

// Even offline, make the reflection relevant to the reason the user actually chose.
export const intentQuestions: Record<Reason, string> = {
  hold: 'What time frame did you have in mind when you opened this position?',
  momentum: 'What would tell you whether the momentum you noticed lasted?',
  dip: 'What made the lower price interesting to you?',
  profit: 'How did this result compare with the gain you hoped to lock in?',
  reduce: 'How much exposure did you want to keep after the sale?',
  experiment: 'What outcome would help you judge the idea you were testing?',
  explore: 'What surprised you about this trade?',
}

// The API accepts only categories. Amounts, names, mints and free-form notes stay out.
export function parseContext(input: unknown): MentorContext | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return
  if (Object.keys(input).some((key) => !['topic', 'side', 'reason', 'outcome'].includes(key)))
    return
  const { topic, side, reason, outcome } = input as MentorContext
  if (typeof topic !== 'string' || !Object.hasOwn(lessons, topic)) return
  if (reason !== undefined && (typeof reason !== 'string' || !Object.hasOwn(reasons, reason)))
    return
  if (side !== undefined && side !== 'buy' && side !== 'sell') return
  if (outcome !== undefined && !['ahead', 'behind', 'even'].includes(outcome)) return
  return { topic, side, reason, outcome }
}
