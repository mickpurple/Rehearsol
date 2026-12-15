import { marketMints, portfolioValues } from '@/lib/dashboard'
import { money, quantity, short } from '@/lib/format'
import { fresh, mirrorWallet, type Session, type Wallet } from '@/lib/session'
import { known } from '@/lib/tokens'
import { useMarket } from '../_hooks/use-market'
import { Credit } from '../_components/token-list'

export type WalletSetup = { start: (session: Session) => void; busy: boolean }

export function WalletPreview({
  snapshot,
  start,
  busy,
  back,
  retry,
}: WalletSetup & {
  snapshot: Wallet
  retry: () => void
  back: () => void
}) {
  const session = { ...fresh(), wallet: snapshot }
  // Fetch prices without registering any holdings until the copy is confirmed.
  const { prices, live, refreshing, now } = useMarket(
    true,
    marketMints(session, undefined, []),
    0,
    '',
  )
  const { wallet, actual, walletReady } = portfolioValues(session, prices)
  if (!wallet) return null
  const expired = now - snapshot.time >= 120_000
  const problem = expired
    ? 'Snapshot expired. Read the wallet again.'
    : !walletReady || !live
      ? 'Wallet details or prices unavailable. Try again.'
      : !actual.total
        ? 'No supported holdings to copy.'
        : undefined
  return (
    <>
      <p>
        <span className="tag">Read-only</span> {short(snapshot.address)}
      </p>
      {refreshing ? (
        <p role="status">Checking prices…</p>
      ) : (
        <>
          <p className="note">
            {wallet.omitted} assets excluded. Review compares your practice trades with this
            read-only wallet. No signatures or transfers.
          </p>
          {problem ? (
            <p className="warn" role="alert">
              {problem}
            </p>
          ) : (
            <>
              <strong role="status">{money(actual.total)} in supported holdings</strong>
              <div className="group">
                {Object.entries(wallet.holdings).map(([mint, units]) => {
                  const token = known[mint] ?? wallet.tokens.find((t) => t.mint === mint)!
                  return (
                    <div className="summary" key={mint} data-stacked={token.symbol.length > 8}>
                      {token.name}
                      <b>
                        {quantity(units)} {token.symbol}
                      </b>
                    </div>
                  )
                })}
              </div>
            </>
          )}
          <Credit />
          {problem ? (
            <button className="primary wide" onClick={retry}>
              Retry wallet
            </button>
          ) : (
            <button
              className="primary wide"
              disabled={busy}
              onClick={() => {
                if (Date.now() - snapshot.time >= 120_000) return retry()
                start(mirrorWallet(session, wallet, actual.total, prices))
              }}
            >
              {busy ? 'Saving…' : 'Copy to practice'}
            </button>
          )}
        </>
      )}
      <button className="secondary wide" disabled={busy} onClick={back}>
        Back to wallet entry
      </button>
    </>
  )
}
