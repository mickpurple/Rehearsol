import { ChevronRight, EyeOff, History, Wallet, X } from 'lucide-react'
import { watchWallet } from '@/lib/session'
import type { ScreenProps } from '../_components/screen'

export function Settings({ nav, portfolio }: ScreenProps) {
  async function disconnect() {
    // Removing a watch address keeps any independent practice copy.
    const saved = await portfolio.update((session) => {
      if (session.wallet?.address !== portfolio.wallet?.address)
        throw Error('The watched wallet changed in another tab.')
      return watchWallet(session, undefined)
    })
    if (!saved) return
    nav.go('Home', false)
  }

  return (
    <>
      <button className="row" onClick={() => nav.open({ kind: 'manage' })}>
        Manage portfolios <ChevronRight />
      </button>
      <button className="row" onClick={() => nav.open({ kind: 'wallet' })}>
        {portfolio.wallet ? 'Change wallet' : 'Watch a wallet'} <Wallet />
      </button>
      {portfolio.wallet && (
        <button className="row" onClick={disconnect}>
          Remove watched wallet <X />
        </button>
      )}
      <button className="row" onClick={nav.showHistory}>
        Practice history <History />
      </button>
      <button className="row" onClick={nav.toggleHidden}>
        {nav.hidden ? 'Show' : 'Hide'} amounts <EyeOff />
      </button>
      <p className="note">
        This browser saves your practice activity and watch address. The app server and Solana RPC
        receive the public address to read balances. Review can also send it to Helius to estimate
        missing wallet history. Hiding amounts masks overview balances only. Background pricing
        shares practice token mints with the tracker. It receives no amounts, notes or wallet
        addresses.
      </p>
      <p className="note">
        Opening an insight can send its topic, trade side, intent category and relative outcome to
        the configured AI provider (OpenAI or Groq). Private notes, amounts and wallet addresses
        stay out of that request.
      </p>
    </>
  )
}
