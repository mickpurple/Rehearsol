import { useEffect, useRef, useState } from 'react'
import { balance, date, short, time } from '@/lib/format'
import { errText } from '@/lib/request'
import { mirrorWallet, watchWallet } from '@/lib/session'
import { WalletWarning, type ScreenProps } from '../_components/screen'
import { readWallet } from '../_hooks/use-wallet-refresh'

type PhantomWindow = Window & {
  phantom?: { solana?: { connect: () => Promise<{ publicKey: { toString: () => string } }> } }
}

// Only the public address is needed for a watch-only snapshot.
async function phantomAddress() {
  const provider = (window as PhantomWindow).phantom?.solana
  if (!provider) throw Error('Phantom is unavailable here. Paste a public address instead.')
  try {
    const result = await provider.connect()
    return result.publicKey.toString()
  } catch {
    throw Error('Connection cancelled.')
  }
}

export function WatchWallet({ portfolio, nav }: ScreenProps) {
  const [address, setAddress] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const closed = useRef(false)

  // Closing the sheet cancels the effect of any late wallet response.
  useEffect(() => {
    closed.current = false
    return () => {
      closed.current = true
    }
  }, [])

  async function load(usePhantom: boolean) {
    setBusy(true)
    setError('')
    try {
      const key = usePhantom ? await phantomAddress() : address.trim()
      if (closed.current) return
      if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key))
        throw Error('Paste a public Solana address only.')
      const snapshot = await readWallet(key, portfolio.session)
      if (closed.current) return
      portfolio.update((current) => watchWallet(current, snapshot))
      nav.go('Home', true)
    } catch (error) {
      if (!closed.current) setError(errText(error))
    } finally {
      if (!closed.current) setBusy(false)
    }
  }

  return (
    <>
      <p>
        Paste a public Solana address or connect Phantom for read-only access. Never enter a
        recovery phrase.
      </p>
      <label className="field">
        Public address
        <input
          aria-label="Public address"
          placeholder="Solana wallet address"
          maxLength={44}
          disabled={busy}
          value={address}
          onChange={(event) => setAddress(event.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="warn">
          {error}
        </p>
      )}
      <button
        className="primary wide"
        disabled={busy || !address.trim()}
        onClick={() => load(false)}
      >
        {busy ? 'Reading…' : 'View wallet'}
      </button>
      <button className="secondary wide" disabled={busy} onClick={() => load(true)}>
        Connect Phantom
      </button>
      <p className="note">
        The public address is stored on this device and sent to the app server and Solana RPC to
        read balances. No signatures requested.
      </p>
    </>
  )
}

export function MirrorWallet({ nav, portfolio }: ScreenProps) {
  const { wallet, canMirror, actual, update, walletReady } = portfolio
  if (!wallet) return <p>No watch-only wallet selected.</p>

  function mirror() {
    if (!wallet || !canMirror) return
    update((current) => mirrorWallet(current, wallet, actual.total, portfolio.prices))
    nav.go('Home', false)
    nav.notify('Practice copy created. Your wallet stays read-only.')
  }

  return (
    <>
      <strong>{short(wallet.address)}</strong>
      {walletReady && (
        <p>
          {balance(actual.total, nav.hidden)} across {Object.keys(wallet.holdings).length}{' '}
          supported positions. {wallet.omitted} assets excluded.
        </p>
      )}
      <p className="note">
        Wallet snapshot · {date(wallet.time)} at {time(wallet.time)}
      </p>
      <WalletWarning nav={nav} portfolio={portfolio} />
      <p>
        This replaces your practice holdings, trades and plans with an independent copy. Your
        real wallet stays unchanged.
      </p>
      <button className="primary wide" disabled={!canMirror} onClick={mirror}>
        Create practice copy
      </button>
      {portfolio.walletStatus === 'ready' &&
        !portfolio.incomplete &&
        (!actual.total || !!actual.missing) && (
          <p className="warn">A priced wallet balance is required.</p>
        )}
    </>
  )
}
