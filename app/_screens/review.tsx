import { useState } from 'react'
import { initialRange, rangeEnd } from '@/lib/timeline'
import { ChevronDown, ChevronLeft } from 'lucide-react'
import { Privacy, Screen, WalletWarning, type ScreenProps } from '../_components/screen'
import { useWalletHistory } from '../_hooks/use-history'
import { Decisions, TradeHistory } from './decisions'
import { ReviewHeadline, ReviewSummary, reviewResult } from './review-result'

export function Review({ nav, portfolio }: ScreenProps) {
  const { peers, current, linked, touched } = portfolio
  const [range, setRange] = useState(() => initialRange(current.ticks))
  const end = rangeEnd(current.ticks, portfolio.now)
  const history = nav.tradePage !== undefined
  const benchmark = nav.benchmark
  // A missing/deleted peer falls back to the active portfolio's default.
  const peer =
    typeof benchmark === 'object' ? peers.find((p) => p.id === benchmark.peerId) : undefined
  const wallet = linked && !peer && benchmark !== 'held'
  useWalletHistory(
    portfolio.book,
    portfolio.walletSlots,
    wallet && !history && !nav.hidden,
    portfolio.save,
  )
  const empty = !peer && !touched
  const result =
    !history && !empty && !nav.hidden
      ? reviewResult(portfolio, wallet, range, end, peer)
      : undefined
  const walletPaused = wallet && (portfolio.walletStatus !== 'ready' || portfolio.incomplete)
  const waiting = !empty && !result && !walletPaused && (nav.hidden || portfolio.live)
  const canRetry = !nav.hidden && !portfolio.refreshing && !current.pendingUSD
  const hero = (
    <>
      <div className="titleRow reviewTitle">
        {history && (
          <button aria-label="Back to Review" onClick={() => nav.go('Review')}>
            <ChevronLeft />
          </button>
        )}
        <h1 className="title">{history ? 'Trades' : 'Review'}</h1>
        {peers.length > 0 && (
          <button
            className="mode"
            aria-haspopup="dialog"
            onClick={() => nav.open({ kind: 'choose' })}
          >
            <span>{current.name}</span>
            <ChevronDown />
          </button>
        )}
        <Privacy nav={nav} />
      </div>
      {!history && (linked || peers.length > 0) && (
        <div className="chips segmented reviewOptions" role="group" aria-label="Compare with">
          {linked && (
            <button aria-pressed={wallet} onClick={() => nav.setBenchmark(undefined)}>
              My wallet
            </button>
          )}
          <button aria-pressed={!wallet && !peer} onClick={() => nav.setBenchmark('held')}>
            If held
          </button>
          {peers.length > 0 && (
            <button
              aria-haspopup="dialog"
              aria-pressed={!!peer}
              onClick={() => nav.open({ kind: 'benchmark' })}
            >
              Portfolio <ChevronDown />
            </button>
          )}
        </div>
      )}
      {result && <ReviewHeadline result={result} now={end} range={range} setRange={setRange} />}
    </>
  )
  const layout = history ? 'list' : empty ? 'compact' : 'split'
  return (
    <Screen nav={nav} portfolio={portfolio} hero={hero} layout={layout}>
      {history ? (
        <TradeHistory nav={nav} portfolio={portfolio} />
      ) : (
        <>
          {walletPaused && <WalletWarning nav={nav} portfolio={portfolio} />}
          {result && <ReviewSummary result={result} nav={nav} />}
          {waiting &&
            (canRetry ? (
              <button className="warn" onClick={nav.refresh}>
                Comparison prices incomplete. Retry prices
              </button>
            ) : (
              <p className="note" role="status">
                {nav.hidden
                  ? 'Show amounts to see your comparison.'
                  : 'Waiting for current prices for both balances.'}
              </p>
            ))}
          <Decisions nav={nav} portfolio={portfolio} empty={empty} />
        </>
      )}
    </Screen>
  )
}
