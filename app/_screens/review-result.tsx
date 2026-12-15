import { ChevronRight } from 'lucide-react'
import { walletEstimates, walletReviewTicks } from '@/lib/wallet-history'
import { comparePractices } from '@/lib/compare-practices'
import { periodStart, ranges, type Range } from '@/lib/timeline'
import { date, periodLabel, money, number, percent, time } from '@/lib/format'
import { comparisonInsight, portfolioInsight, walletInsight } from '@/lib/insights'
import type { Practice } from '@/lib/portfolios'
import { Chart, type RangeControls } from '../_components/chart'
import { MentorCard } from '../_components/mentor-card'
import type { ScreenProps } from '../_components/screen'
import { Balance } from '../_components/ui'
import type { Modal } from '../_hooks/use-navigation'

type Side = { name: string; amount: string; modal: Modal }

// Each benchmark supplies the same headline, chart, balance rows and optional insight.
export function reviewResult(
  portfolio: ScreenProps['portfolio'],
  wallet: boolean,
  range: Range,
  end: number,
  peer?: Practice,
) {
  const { current, live, prices, now, tokens, analysis, practice, actual, session } = portfolio
  if (!live || practice.missing || current.pendingUSD) return
  const left: Side = {
    name: 'Practice',
    amount: money(practice.total),
    modal: { kind: 'holdings', id: current.id },
  }
  if (peer) {
    // Compare returns from the first shared observation, even for different budgets.
    const report = comparePractices(current, peer, prices, now, end - ranges[range])
    if (!report) return
    const { points, result, first, delta } = report
    const waiting = points.length < 2
    const right: Side = {
      name: peer.name,
      amount: waiting ? money(report.right) : percent(result.right, 1),
      modal: { kind: 'holdings', id: peer.id },
    }
    return {
      left: {
        ...left,
        name: current.name,
        amount: waiting ? left.amount : percent(result.left, 1),
      },
      right,
      delta: waiting ? undefined : delta * 100,
      returns: true,
      since: first.time,
      against: peer.name,
      points: points.map((p) => ({ ...p, left: 1 + p.left, right: 1 + p.right })),
      note: waiting
        ? 'Waiting for a second shared price update.'
        : 'Returns since ' +
          date(first.time) +
          ' at ' +
          time(first.time) +
          ', when both had prices.',
      insight: !waiting ? comparisonInsight(report, current.name, peer.name, tokens) : undefined,
    }
  }
  const key = wallet ? 'wallet' : 'held'
  const first = periodStart(session.ticks, range, end, key)
  const other = wallet ? actual.total : analysis?.held
  if (other === undefined || (wallet && !portfolio.comparisonReady)) return
  const right: Side = {
    name: wallet ? 'My wallet' : 'If held',
    amount: money(other),
    modal: wallet ? { kind: 'holdings' } : { kind: 'held' },
  }
  const points: { time: number; step?: number; left?: number; right?: number }[] = (
    wallet ? walletReviewTicks(session.ticks) : session.ticks
  ).map((t) => ({ time: t.time, step: t.step, left: t.practice, right: t[key] }))
  let recovered = false
  if (wallet && portfolio.book.walletGaps) {
    const slots = portfolio.walletSlots
    const totals = walletEstimates(current, portfolio.book.walletGaps, slots)
    const existing = new Map(points.map((point) => [point.time, point]))
    for (const [time, value] of totals) {
      const point = existing.get(time)
      if (point && point.right === undefined) {
        point.right = value
        recovered = true
      }
    }
    for (const { time, step } of slots) {
      const value = totals.get(time)
      if (value === undefined || existing.has(time)) continue
      points.push({ time, step, right: value })
      recovered = true
    }
    if (recovered) points.sort((a, b) => a.time - b.time)
  }
  return {
    left,
    right,
    // Compare changes in dollar value, including transfers on the wallet side.
    delta:
      range === 'All'
        ? practice.total - other
        : first
          ? practice.total - first.practice - (other - first[key]!)
          : undefined,
    since: first?.time,
    returns: false,
    against: wallet ? 'your wallet' : 'holding',
    points,
    note: wallet
      ? 'Wallet totals include transfers.' +
        (recovered ? ' Some wallet values are estimated from Helius history.' : '') +
        (portfolio.wallet?.omitted ? ' ' + portfolio.wallet.omitted + ' assets omitted.' : '')
      : undefined,
    insight:
      wallet && portfolio.wallet
        ? walletInsight(session.holdings, portfolio.wallet.holdings, prices, tokens)
        : analysis && portfolioInsight(analysis, tokens, false),
  }
}

type Result = NonNullable<ReturnType<typeof reviewResult>>

export function ReviewHeadline({
  result,
  now,
  range,
  setRange,
}: { result: Result; now: number } & RangeControls) {
  const { delta, against, returns, points, left, right } = result
  const even = delta !== undefined && Math.abs(delta) < 0.005
  return (
    <div className={returns ? 'peerChart' : 'reviewChart'}>
      {delta === undefined ? (
        <span className="balance">—</span>
      ) : returns ? (
        <span className="balance" data-size={Math.abs(delta) >= 1000 ? 'small' : undefined}>
          {even ? '0' : (delta > 0 ? '+' : '−') + number(Math.abs(delta), 2)}{' '}
          <span className="points">pts</span>
        </span>
      ) : (
        <Balance value={delta} signed />
      )}
      <div className="intro">
        {delta === undefined
          ? 'Waiting for paired readings'
          : (even ? 'Even with ' : delta > 0 ? 'Ahead of ' : 'Behind ') +
            against +
            (range !== 'All' && result.since !== undefined
              ? ' · ' + periodLabel(range, result.since, now)
              : '')}
      </div>
      {points.length > 0 && (
        <Chart
          now={now}
          range={range}
          setRange={setRange}
          label={left.name + ' and ' + right.name + (returns ? ' returns' : ' balances')}
          names={[left.name, right.name]}
          returns={returns}
          values={points.map((p) => p.left)}
          other={points.map((p) => p.right)}
          times={points.map((p) => p.time)}
          steps={points.map((p) => p.step)}
        />
      )}
    </div>
  )
}

export function ReviewSummary({ result, nav }: Pick<ScreenProps, 'nav'> & { result: Result }) {
  const { left, right, returns, note, insight } = result
  return (
    <>
      <div className="group reviewTotals" data-peer={returns}>
        {[left, right].map((side, i) => (
          <button
            key={i}
            className="row"
            aria-haspopup="dialog"
            onClick={() => nav.open(side.modal)}
          >
            <span>{side.name}</span>
            <b>{side.amount}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
      {note && <p className="note reviewNote">{note}</p>}
      <MentorCard key={left.name + '-' + right.name} insight={insight} />
    </>
  )
}
