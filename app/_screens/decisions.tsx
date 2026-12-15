import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { patternInsight } from '@/lib/insights'
import { MentorCard } from '../_components/mentor-card'
import type { ScreenProps } from '../_components/screen'
import { TradeList } from '../_components/trade-list'
import { Rings, Spark } from '../_components/ui'

export function Decisions({ nav, portfolio, empty }: ScreenProps & { empty: boolean }) {
  const { trades } = portfolio.session
  if (empty) return <FirstTrade nav={nav} />
  if (!trades.length)
    return (
      <button className="secondary wide" onClick={nav.pick}>
        Make your first practice trade
      </button>
    )
  return (
    <>
      <div className="heading">
        <h2>Your decisions</h2>
        <button className="link" onClick={nav.showHistory}>
          See all <ArrowUpRight />
        </button>
      </div>
      <TradeList nav={nav} portfolio={portfolio} trades={trades.slice(0, 3)} />
    </>
  )
}

function FirstTrade({ nav }: Pick<ScreenProps, 'nav'>) {
  return (
    <div className="empty">
      <Spark />
      <h2>What if you just held?</h2>
      <p>Make a practice trade to see how it compares with keeping what you started with.</p>
      <button className="primary wide" onClick={() => nav.go('Explore', false)}>
        Explore tokens
      </button>
    </div>
  )
}

export function TradeHistory({ nav, portfolio }: ScreenProps) {
  const { page, pages, trades } = portfolio.history
  if (!trades.length) return <FirstTrade nav={nav} />
  function turn(next: number) {
    nav.setTradePage(next)
    window.scrollTo(0, 0)
  }
  return (
    <>
      <p className="note">
        Each trade compares what you received with what you gave up, at today’s prices. Later trades
        are ignored.
      </p>
      {!nav.hidden && page === 0 && (
        <MentorCard insight={patternInsight(portfolio.session.trades)} />
      )}
      <div className="caption">
        <span>Practice trades</span>
        <span>vs holding</span>
      </div>
      <TradeList nav={nav} portfolio={portfolio} trades={trades} />
      {pages > 1 && (
        <div className="caption">
          <button className="link" disabled={page === 0} onClick={() => turn(page - 1)}>
            <ChevronLeft /> Newer
          </button>
          {page + 1} / {pages}
          <button className="link" disabled={page + 1 >= pages} onClick={() => turn(page + 1)}>
            Older <ChevronRight />
          </button>
        </div>
      )}
      <button className="compareLink" onClick={() => nav.open({ kind: 'analysis' })}>
        <Rings /> Portfolio profit &amp; loss <ChevronRight />
      </button>
    </>
  )
}
