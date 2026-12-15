import type { PracticeComparison } from './compare-practices.ts'
import type { analyze } from './analysis.ts'
import { dailyMove, marketRisks } from './discovery.ts'
import { money, number, signedMoney } from './format.ts'
import { horizons, share, reasons, type Reason, type Horizon } from './journal.ts'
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
    const gap = pct(-result.difference / result.kept)
    const shortfall =
      !hidden && result.difference <= -0.01 ? money(-result.difference) + ' (' + gap + ')' : gap
    flags.push({
      topic: 'quote',
      text: 'At current prices, you’d get ' + shortfall + ' less than you give up.',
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
      const before = share(holdings, token.mint, marks)
      flags.push({
        topic: 'concentration',
        text:
          before && pct(before) !== pct(after)
            ? token.symbol +
              ' would go from ' +
              pct(before) +
              ' to about ' +
              pct(after) +
              ' of your practice balance.'
            : token.symbol + ' would make up about ' + pct(after) + ' of your practice balance.',
      })
    }
    const last = session.trades.filter((t) => tradeMint(t) === token.mint).slice(0, 2)
    if (
      last.length === 2 &&
      last.every((t) => t.input === USD && t.entry && t.entry.tokenUsd > mark.usd)
    ) {
      flags.push({
        topic: 'repeated',
        text: token.symbol + ' is priced lower than at your last two buys.',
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
  if (report.profit === undefined) return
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
  // A missing price for a sold asset can block holding comparisons but not allocation.
  if (report.impact === undefined) return
  // Split realized and open results when that explains more than another copy of the chart total.
  if (
    !home &&
    report.open !== undefined &&
    Math.abs(report.open) >= 0.005 &&
    Math.abs(report.realized) >= 0.005
  ) {
    return {
      summary:
        'Your P&L includes ' +
        signedMoney(report.realized) +
        ' from sales and ' +
        signedMoney(report.open) +
        ' from what you still own.',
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

const periods = { '1h': '1 hour', '24h': '24 hours', '7d': '7 days' } as const

// Compare actual checks on this fill. Never substitute today's quote for a missing check.
function timingChange(trade: Trade) {
  const checks = horizons.flatMap(({ label }) => {
    const delta = trade.checkpoints?.[label]?.difference
    return delta !== undefined && Number.isFinite(delta) ? [{ label, delta }] : []
  })
  if (checks.length < 2) return
  const first = checks[0]
  const last = checks[checks.length - 1]
  if (outcome(first.delta) === 'even' || outcome(last.delta) === 'even') return
  if (outcome(first.delta) === outcome(last.delta)) return
  const describe = ({ label, delta }: (typeof checks)[number]) =>
    money(Math.abs(delta)) + (delta > 0 ? ' ahead' : ' behind') + ' after ' + periods[label]
  return 'Compared with holding, this trade was ' + describe(first) + ' and ' + describe(last) + '.'
}

export function tradeInsight(trade: Trade, difference: number, symbol: string): Insight {
  const buy = trade.input === USD
  const { realized, before, after, change } = trade.entry ?? {}
  const reason = trade.intent?.reason
  const context: MentorContext = {
    reason,
    outcome: outcome(difference),
    topic: buy ? 'purchase' : 'sale',
    side: buy ? 'buy' : 'sell',
  }
  const allocation =
    before !== undefined && after !== undefined && pct(before) !== pct(after)
      ? symbol + ' went from ' + pct(before) + ' to ' + pct(after) + ' of your practice balance.'
      : undefined
  const timing = timingChange(trade)
  // For a reduction, the change in portfolio share answers the user's stated goal.
  if (!buy && reason === 'reduce' && allocation)
    return { context, summary: allocation, details: timing ? [timing] : undefined }
  if (!buy && realized !== undefined) {
    const holding =
      context.outcome === 'even'
        ? 'Holding would be even today.'
        : 'Keeping ' +
          symbol +
          ' would be worth ' +
          money(Math.abs(difference)) +
          (difference < 0 ? ' more today.' : ' less today.')
    return {
      context,
      summary: 'Your result when you sold was ' + signedMoney(realized) + '. ' + holding,
      details: timing ? [timing] : undefined,
    }
  }
  // A historical reversal says nothing about the trade's current outcome.
  if (timing) return { summary: timing, context: { topic: 'timing', side: context.side, reason } }
  if (
    change != null &&
    Number.isFinite(change) &&
    (Math.abs(change) >= dailyMove || reason === 'momentum' || reason === 'dip')
  ) {
    const move = number(Math.abs(change), 1)
    return {
      summary:
        'When you traded ' +
        symbol +
        ', its 24h change was ' +
        (move === '0' ? '' : change > 0 ? '+' : '−') +
        move +
        '%.',
      context,
    }
  }
  return {
    summary:
      allocation ??
      (buy
        ? 'This compares your original purchase with keeping the USDC you spent.'
        : 'This compares the USDC you received with keeping the tokens you sold.'),
    context,
  }
}

// Require five observations of the same side and horizon, and a clear majority.
// Even results count toward the denominator. Missing observations never do.
function outcomePattern(
  group: Trade[],
  side: 'buy' | 'sell',
  reason?: Reason,
  rising = false,
): Insight | undefined {
  if (group.length < 5) return
  const noun = side === 'buy' ? 'buys' : 'sales'
  const description = reason
    ? noun + ' tagged “' + reasons[reason] + '”'
    : rising
      ? 'buys after a sharp rise'
      : noun
  const benchmark = side === 'buy' ? 'USDC' : 'the tokens you sold'
  const difference = (trade: Trade, label: Horizon) => trade.checkpoints?.[label]?.difference
  const order: Horizon[] = reason === 'hold' ? ['7d', '24h', '1h'] : ['24h', '7d', '1h']
  for (const label of order) {
    const marked = group.filter((t) => Number.isFinite(difference(t, label)))
    if (marked.length < 5) continue
    const behind = marked.filter((t) => difference(t, label)! <= -0.005).length
    const ahead = marked.filter((t) => difference(t, label)! >= 0.005).length
    const count = Math.max(behind, ahead)
    if (count < marked.length * 0.7) continue
    const details: string[] = []
    // The headline already gives the sample size. Only call out gaps in coverage.
    if (marked.length !== group.length)
      details.push(
        marked.length + ' of ' + group.length + ' matching trades had a ' + label + ' check.',
      )
    // Look for an early lead that faded on those same trades.
    if (label !== '1h' && behind > ahead) {
      const paired = marked.filter((t) => Number.isFinite(difference(t, '1h')))
      const reversed = paired.filter(
        (t) => difference(t, '1h')! >= 0.005 && difference(t, label)! <= -0.005,
      )
      if (paired.length >= 5 && reversed.length >= paired.length * 0.7)
        details.push(
          reversed.length === marked.length
            ? 'All ' + marked.length + ' were ahead after 1 hour.'
            : 'Of the ' +
                paired.length +
                ' with both checks, ' +
                reversed.length +
                ' were ahead after 1 hour but behind after ' +
                periods[label] +
                '.',
        )
    }
    if (rising) details.push('The token had risen at least 20% in a day before each buy.')
    if (side === 'sell' && behind > ahead)
      details.push('A sale can meet your goal even if keeping the tokens was worth more later.')
    return {
      summary:
        count +
        ' of ' +
        marked.length +
        ' ' +
        description +
        (behind > ahead ? ' trailed ' : ' were ahead of ') +
        benchmark +
        ' after ' +
        periods[label] +
        '.',
      context: { topic: 'pattern', side, reason, outcome: behind > ahead ? 'behind' : 'ahead' },
      details,
    }
  }
}

export function patternInsight(trades: Trade[]): Insight | undefined {
  const purchases = trades.filter((t) => t.input === USD)
  const sales = trades.filter((t) => t.output === USD)
  const buys = purchases.filter((t) => t.entry?.change != null)
  const rising = buys.filter((t) => t.entry!.change! >= dailyMove)

  // Prefer a stated goal to a guess about motivation. Never inspect private notes.
  const intents = new Set(trades.map((t) => t.intent?.reason))
  for (const reason of intents) {
    if (!reason || !Object.hasOwn(reasons, reason)) continue
    const matches = (t: Trade) => t.intent?.reason === reason
    const pattern =
      outcomePattern(purchases.filter(matches), 'buy', reason) ??
      outcomePattern(sales.filter(matches), 'sell', reason)
    if (pattern) return pattern
  }

  const pattern =
    outcomePattern(rising, 'buy', undefined, true) ??
    outcomePattern(purchases, 'buy') ??
    outcomePattern(sales, 'sell')
  if (pattern) return pattern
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
  if (points.filter((p) => !p.estimatedXO).length >= 3 && Math.abs(leftDrop - rightDrop) >= 0.01) {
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

// Compare quantities, not inferred transfers or trading performance.
export function walletInsight(
  practice: Session['holdings'],
  wallet: Session['holdings'],
  prices: Prices,
  tokens: Record<string, Token>,
): Insight | undefined {
  const mints = new Set([...Object.keys(practice), ...Object.keys(wallet)])
  const largest = [...mints]
    .filter((mint) => mint !== USD && tokens[mint] && prices[mint])
    .map((mint) => ({
      mint,
      difference: ((practice[mint] ?? 0) - (wallet[mint] ?? 0)) * prices[mint].usd,
    }))
    .sort((a, b) => Math.abs(b.difference) - Math.abs(a.difference))[0]
  if (!largest || Math.abs(largest.difference) < 0.005) return
  return {
    summary:
      'You hold ' +
      (largest.difference > 0 ? 'more ' : 'less ') +
      tokens[largest.mint].symbol +
      ' in practice than in your wallet.',
    details: [
      'The difference is worth ' + money(Math.abs(largest.difference)) + ' at the current price.',
    ],
    context: { topic: 'wallet' },
  }
}
