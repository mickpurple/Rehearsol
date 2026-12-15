import { reasons, type Reason } from './journal.ts'

// These explanations are always available, including while a quote is counting down.
export const lessons = {
  drawdown: [
    'This measures the biggest fall from an earlier high during the same period. A portfolio can finish ahead after a bigger fall.',
    'How would you feel about the drops along the way to that result?',
  ],
  exposure: [
    'The same price change has a bigger percentage effect on the portfolio with the larger share of this token.',
    'What mix were you trying to test in each portfolio?',
  ],
  wallet: [
    'This compares how many tokens you have on each side. Wallet transfers can change the gap too.',
    'What changed in your practice portfolio since you copied your wallet?',
  ],
  returns: [
    'Percentage returns compare portfolios of different sizes over the same period. Similar holdings today can hide differences in timing.',
    'What did you do differently during the time both portfolios were tracked?',
  ],
  concentration: [
    'The larger the share, the more a price move affects your practice balance.',
    'How much of your practice balance do you want tied to this token?',
  ],
  liquidity: [
    'Liquidity describes the funds available for swaps. A large order in a small pool can move the price.',
    'How might the size of your order affect the quote?',
  ],
  volume: [
    'Volume is the value traded recently. When trading is quiet, the last price may differ from your quote.',
    'How close is your quote to the price you saw?',
  ],
  movement: [
    'The daily change covers the past day. It can’t tell you which way the price goes next.',
    'What drew your attention to this token besides the price change?',
  ],
  missing: [
    'Some market data is missing. An unknown value is different from a measured zero.',
    'Which missing detail would help you understand the trade?',
  ],
  mint: [
    'The mint address identifies a token on Solana. Different tokens can use the same logo, name or symbol.',
    'How can you check that this is the token you had in mind?',
  ],
  pool: [
    'A new pool can trade a token that has been around for much longer. The listing describes the pool’s history.',
    'How much do you know about trading activity in this pool?',
  ],
  quote: [
    'We priced both sides of the quote at current market prices. The gap can reflect timing or the swap route.',
    'How does what you’d receive compare with what you expected?',
  ],
  repeated: [
    'Another purchase increases this token’s share of your balance and can change your average cost.',
    'What has changed since your earlier purchases?',
  ],
  impact: [
    'The comparison keeps your original quantities fixed and values them today. It includes the effect of sales and ignores later wallet transfers.',
    'Which decision explains the biggest change from your starting holdings?',
  ],
  profit: [
    'Sales lock in a result at the time you trade. The value of what you still own can keep changing.',
    'Which part of the result surprised you most?',
  ],
  allocation: [
    'A price move here affects your total more than the same percentage move in a smaller position.',
    'How does this share compare with what you had in mind?',
  ],
  sale: [
    'A sale measures gain or loss against your average cost. Holding compares the two sides at today’s prices.',
    'What did you want this sale to accomplish at the time?',
  ],
  purchase: [
    'We compare what you bought with the USDC you spent. Later sales don’t change this comparison.',
    'What would help you decide whether your original idea held up?',
  ],
  timing: [
    'These checks revisit the same trade at different times. The prices change while the original amounts stay fixed.',
    'Which point in time fits what you wanted to test?',
  ],
  pattern: [
    'Several trades can reflect the same market move. These results can’t tell you what happens next.',
    'How does the comparison fit what you wanted from those trades?',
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

export function mentorStage({ topic, side }: MentorContext) {
  if (topic === 'pattern') return 'history'
  if (topic === 'purchase' || topic === 'sale' || topic === 'timing') return 'completed'
  return side ? 'pending' : 'portfolio'
}

// A single trade and a group of trades answer different questions.
const questions: Record<Reason, { trade: string; pattern: string }> = {
  hold: {
    trade: 'How much of your planned holding time has passed?',
    pattern: 'How does this check line up with how long you planned to keep these tokens?',
  },
  momentum: {
    trade: 'How long did you expect the price move to last?',
    pattern: 'How long did you expect each price move to last?',
  },
  dip: {
    trade: 'What were you comparing the price with when you called it a dip?',
    pattern: 'What did you count as a dip across these purchases?',
  },
  profit: {
    trade: 'How did the result at the time of sale compare with your goal?',
    pattern: 'How often did the result at the time of sale meet your goal?',
  },
  reduce: {
    trade: 'How much of your balance did you want tied to this token after selling?',
    pattern: 'How close did these sales bring you to the mix you wanted?',
  },
  experiment: {
    trade: 'What result would change your mind about the idea you tested?',
    pattern: 'What did you keep the same across these tests?',
  },
  explore: {
    trade: 'What surprised you about this trade?',
    pattern: 'What did these trades help you notice?',
  },
}

// The model and the offline card start from the same question. A warning stays
// about the pending decision, even when a trade intent is already selected.
export function reflectionFor(context: MentorContext): Reflection {
  const { topic, reason, outcome } = context
  const [lesson, prompt] = lessons[topic]
  const explanation =
    topic === 'sale' && reason === 'reduce'
      ? 'Selling leaves less of your balance exposed to changes in this token’s price.'
      : lesson
  const intent = reason && Object.hasOwn(questions, reason) ? questions[reason] : undefined
  let question: string = prompt
  if (topic === 'pattern' && intent) question = intent.pattern
  if (mentorStage(context) === 'completed') {
    if (intent) question = intent.trade
    else if (topic === 'purchase' && outcome === 'even')
      question = 'What time frame makes sense for judging this trade?'
  }
  if (topic === 'movement' && reason === 'momentum')
    question = 'How long would you give this move before checking your idea?'
  if (topic === 'concentration' && reason === 'experiment')
    question = 'How much of your balance do you want to use for this experiment?'
  return { explanation, question }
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
