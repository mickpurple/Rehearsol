import type { PracticeComparison } from './compare-practices.ts'
import type { analyze } from './analysis.ts'
import { dailyMove, marketRisks } from './discovery.ts'
import { money, number, signedMoney } from './format.ts'
import { share, type Reason } from './journal.ts'
import type { Insight, Topic, MentorContext } from './mentor.ts'
import { currentPrices } from './portfolio.ts'
import type { Session } from './session.ts'
import { USD, type Prices, type Quote, type Token } from './tokens.ts'
import { compareTrade, tradeMint, type Trade } from './trades.ts'

const concentration = 0.3
const quoteGap = 0.02
const pct = (share: number) => number(share * 100, 1) + '%'
const outcome = (delta: number): MentorContext['outcome'] =>
  Math.abs(delta) < 0.005 ? 'even' : delta > 0 ? 'ahead' : 'behind'

type Preview = {
  session: Session
  prices: Prices
  token: Token
  side: 'buy' | 'sell'
  amount: number
  quote?: Quote
  reason?: Reason
  now: number
  hidden: boolean
}

// Before review, estimate at the market rate. A reviewed quote supplies the actual quantities.
export function warning({
  session,
  prices,
  token,
  side,
  amount,
  quote,
  reason,
  now,
  hidden,
}: Preview): Insight | undefined {
  const marks = currentPrices(prices, now)
  const mark = marks[token.mint]
  const cash = marks[USD]
  if (!cash || !mark) return
  const flags: { topic: Topic; text: string }[] = []
  const result = quote && compareTrade(quote, marks)
  if (result && result.difference / result.kept <= -quoteGap) {
    flags.push({
      topic: 'quote',
      text:
        'The quoted value is ' +
        pct(-result.difference / result.kept) +
        ' below the value you give up.',
    })
  }
  const { holdings } = session
  if (!hidden && side === 'buy' && amount > 0 && amount <= (holdings[USD] ?? 0)) {
    const spent = quote?.amount ?? amount
    const received = quote?.received ?? (spent * cash.usd) / mark.usd
    const after = share(
      {
        ...holdings,
        [USD]: holdings[USD] - spent,
        [token.mint]: (holdings[token.mint] ?? 0) + received,
      },
      token.mint,
      marks,
    )
    if (after !== undefined && after >= concentration) {
      flags.push({
        topic: 'concentration',
        text: token.symbol + ' would make up about ' + pct(after) + ' of your practice balance.',
      })
    }
    const last = session.trades.filter((t) => tradeMint(t) === token.mint).slice(0, 2)
    if (
      last.length === 2 &&
      last.every((t) => t.input === USD && t.entry && t.entry.tokenUsd > mark.usd)
    ) {
      flags.push({
        topic: 'repeated',
        text: token.symbol + ' is below its market price at both of your last two buys.',
      })
    }
  }
  flags.push(...marketRisks(token, mark, now))
  const [first, ...others] = flags
  if (!first) return
  return {
    summary: first.text,
    context: { topic: first.topic, side, reason },
    details: others.map((flag) => flag.text),
  }
}

type Report = NonNullable<ReturnType<typeof analyze>>
export function portfolioInsight(
  report: Report,
  tokens: Record<string, Token>,
  home: boolean,
): Insight | undefined {
  if (report.impact === undefined || report.profit === undefined) return
  const positions = report.rows.filter((row) => row.mint !== USD)
  const total = report.start + report.profit
  const largest = positions
    .filter((row) => row.value !== undefined && row.value > 0)
    .sort((a, b) => b.value! - a.value!)[0]
  if (home && largest && total > 0 && largest.value! / total >= concentration) {
    return {
      summary:
        tokens[largest.mint].symbol +
        ' makes up ' +
        pct(largest.value! / total) +
        ' of your practice balance.',
      context: { topic: 'allocation' },
      details: [money(largest.value!) + ' of ' + money(total) + ' at current prices.'],
    }
  }
  // Split realized and open results when that explains more than another copy of the chart total.
  if (
    !home &&
    report.open !== undefined &&
    Math.abs(report.open) >= 0.005 &&
    Math.abs(report.realized) >= 0.005
  ) {
    return {
      summary:
        'Sales account for ' +
        signedMoney(report.realized) +
        ' of your P&L. Open positions account for ' +
        signedMoney(report.open) +
        '.',
      context: { topic: 'profit' },
      details: ['These add up to ' + signedMoney(report.profit) + ' since tracking started.'],
    }
  }
  const driver = positions
    .filter((row) => Math.abs(row.impact ?? 0) >= Math.max(0.005, report.start * 0.001))
    .sort((a, b) => Math.abs(b.impact!) - Math.abs(a.impact!))[0]
  if (
    !driver ||
    (!home && positions.length === 1 && Math.abs(driver.impact! - report.impact) < 0.005)
  )
    return
  const delta = driver.impact!
  const symbol = tokens[driver.mint].symbol
  return {
    summary:
      'Your ' +
      symbol +
      ' trades ' +
      (delta > 0 ? 'added ' : 'cost ') +
      money(Math.abs(delta)) +
      ' compared with holding.',
    context: { topic: 'impact', outcome: outcome(delta) },
    details: [
      'Overall practice P&L is ' +
        signedMoney(report.profit) +
        '. The difference from holding is ' +
        signedMoney(report.impact) +
        '.',
    ],
  }
}

export function tradeInsight(trade: Trade, difference: number, symbol: string): Insight {
  const buy = trade.input === USD
  const realized = trade.entry?.realized
  const context = { reason: trade.intent?.reason, outcome: outcome(difference) }
  if (!buy && realized !== undefined) {
    return {
      context: { ...context, topic: 'sale', side: 'sell' },
      summary:
        'Your realized result was ' +
        signedMoney(realized) +
        '. ' +
        (Math.abs(difference) < 0.005
          ? 'Holding would be even today.'
          : 'Keeping ' +
            symbol +
            ' would be worth ' +
            money(Math.abs(difference)) +
            (difference < 0 ? ' more today.' : ' less today.')),
    }
  }
  const before = trade.entry?.before
  const after = trade.entry?.after
  let summary = buy
    ? 'What did you want to learn from this purchase?'
    : 'What was your goal for this sale?'
  if (before !== undefined && after !== undefined && pct(before) !== pct(after))
    summary =
      symbol + ' went from ' + pct(before) + ' to ' + pct(after) + ' of your practice balance.'
  else if (trade.entry?.change != null && Math.abs(trade.entry.change) >= dailyMove)
    summary =
      'At the time of your trade, the daily price change was ' +
      number(trade.entry.change, 1) +
      '%.'
  return {
    summary,
    context: { ...context, topic: buy ? 'purchase' : 'sale', side: buy ? 'buy' : 'sell' },
  }
}

// Only compare like-for-like observation windows. Never count missing prices as losses.
export function patternInsight(trades: Trade[]): Insight | undefined {
  const buys = trades.filter((t) => t.input === USD && t.entry?.change != null)
  const rising = buys.filter((t) => t.entry!.change! >= dailyMove)
  const marked = rising.filter((t) => t.checkpoints?.['24h'])
  if (marked.length >= 5) {
    const behind = marked.filter((t) => t.checkpoints!['24h']!.difference <= -0.005).length
    return {
      summary:
        behind + ' of ' + marked.length + ' buys after a sharp rise trailed USDC after 24 hours.',
      context: { topic: 'pattern', side: 'buy' },
      details: [
        'Includes buys after a rise of at least 20% in a day with a recorded 24h comparison.',
      ],
    }
  }
  if (buys.length >= 5 && rising.length >= 3 && rising.length >= buys.length / 2) {
    return {
      summary:
        rising.length + ' of ' + buys.length + ' buys followed a daily rise of at least 20%.',
      context: { topic: 'pattern', side: 'buy' },
      details: ['Only buys with a recorded daily price change are included.'],
    }
  }
}

// Describe present exposure separately from past performance. Neither establishes a cause.
export function comparisonInsight(
  comparison: PracticeComparison,
  first: string,
  second: string,
  tokens: Record<string, Token>,
): Insight | undefined {
  const { allocations, points, leftDrop, rightDrop } = comparison
  if (points.length >= 3 && Math.abs(leftDrop - rightDrop) >= 0.01) {
    return {
      summary:
        'The biggest observed drop was ' +
        pct(leftDrop) +
        ' for ' +
        first +
        ' and ' +
        pct(rightDrop) +
        ' for ' +
        second +
        '.',
      details: [
        'Only times when both portfolios had prices are included. Moves between observations can be missed.',
      ],
      context: { topic: 'drawdown' },
    }
  }
  const largest = allocations.find((row) => row.mint !== USD && row.gap >= 0.001)
  if (largest) {
    const symbol = tokens[largest.mint]?.symbol ?? 'This token'
    return {
      summary:
        symbol +
        ' makes up ' +
        pct(largest.left) +
        ' of ' +
        first +
        ' and ' +
        pct(largest.right) +
        ' of ' +
        second +
        '.',
      context: { topic: 'exposure' },
      details: ['This is the largest difference in token weights outside USDC at current prices.'],
    }
  }
  if (points.length < 2) return
  return {
    summary: 'The two portfolios have a similar mix of tokens right now.',
    details: [
      'Each token outside USDC differs by less than 0.1 percentage points. Earlier trades may still differ.',
    ],
    context: { topic: 'returns' },
  }
}
