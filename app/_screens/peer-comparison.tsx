import { ChevronDown, ChevronRight } from 'lucide-react'
import type { PracticeComparison } from '@/lib/compare-practices'
import { date, money, number, percent, time } from '@/lib/format'
import { comparisonInsight } from '@/lib/insights'
import type { Practice } from '@/lib/portfolios'
import { Chart } from '../_components/chart'
import { MentorCard } from '../_components/mentor-card'
import type { ScreenProps } from '../_components/screen'
import { TokenIcon } from '../_components/ui'

type ReportProps = { report?: PracticeComparison }

export function ComparisonPicker({ nav, portfolio, peer }: ScreenProps & { peer?: Practice }) {
  return (
    <div className="comparePick">
      <button aria-haspopup="dialog" onClick={() => nav.open({ kind: 'choose' })}>
        <span>{portfolio.current.name}</span> <ChevronDown />
      </button>
      {nav.comparison === 'Portfolio' && (
        <>
          <small>vs</small>
          <button aria-haspopup="dialog" onClick={() => nav.open({ kind: 'benchmark' })}>
            <span>{peer?.name ?? 'If held'}</span> <ChevronDown />
          </button>
        </>
      )}
    </div>
  )
}

export function PeerDifference({
  report,
  peer,
  now,
  name,
}: ReportProps & { peer: Practice; now: number; name: string }) {
  if (!report || report.points.length < 2) return null
  const { delta, points } = report
  const even = Math.abs(delta) < 0.00005
  const gap = number(Math.abs(delta) * 100, 2)
  return (
    <div className="peerChart">
      <span className="balance" data-size={gap.length > 7 ? 'small' : undefined}>
        {even ? 'Even' : gap}
      </span>
      <div className="intro">
        {even
          ? 'Same return so far'
          : 'Percentage point' +
            (gap === '1' ? '' : 's') +
            (delta > 0 ? ' ahead of ' : ' behind ') +
            peer.name}
      </div>
      <Chart
        now={now}
        names={[name, peer.name]}
        returns
        label="Practice returns over the same period"
        values={points.map((p) => 1 + p.left)}
        other={points.map((p) => 1 + p.right)}
        times={points.map((p) => p.time)}
        steps={points.map((p) => p.step)}
      />
    </div>
  )
}

export function PeerResults({
  nav,
  portfolio,
  peer,
  report,
}: ScreenProps & ReportProps & { peer: Practice }) {
  const { current, tokens } = portfolio
  if (nav.hidden) return <p className="note">Show amounts to compare these portfolios.</p>
  if (!report) return <p className="note">Waiting for current prices for both portfolios.</p>
  const { first, result, allocations, points } = report
  const waiting = points.length < 2
  return (
    <>
      <div className="totals peerTotals">
        <button onClick={() => nav.open({ kind: 'choose' })}>
          {current.name}
          <b>{waiting ? money(report.left) : percent(result.left, 1)}</b>
          <small>
            {waiting ? 'Starting value' : money(first.practice) + ' → ' + money(report.left)}
          </small>
        </button>
        <button onClick={() => nav.open({ kind: 'benchmark' })}>
          {peer.name}
          <b>{waiting ? money(report.right) : percent(result.right, 1)}</b>
          <small>
            {waiting ? 'Starting value' : money(first.peer) + ' → ' + money(report.right)}
          </small>
        </button>
      </div>
      <p className="note">
        {waiting ? 'Tracking started' : 'Both returns are measured from'} {date(first.time)} at{' '}
        {time(first.time)}.{' '}
        {waiting
          ? 'The chart will appear after the next shared update.'
          : 'Each uses its own balance at that time.'}
      </p>
      <MentorCard
        key={current.id + peer.id}
        insight={comparisonInsight(report, current.name, peer.name, tokens)}
      />
      <h2>Current allocation</h2>
      <div className="caption weights">
        <span>Token</span>
        <span>{current.name}</span>
        <span>{peer.name}</span>
      </div>
      <div className="group">
        {allocations.map((row) => (
          <button
            className="row weights"
            key={row.mint}
            onClick={() => nav.select(tokens[row.mint])}
          >
            <span>
              <TokenIcon token={tokens[row.mint]} />
              {tokens[row.mint].symbol}
            </span>
            <b>{number(row.left * 100, 2)}%</b>
            <b>{number(row.right * 100, 2)}%</b>
            <ChevronRight />
          </button>
        ))}
      </div>
    </>
  )
}
