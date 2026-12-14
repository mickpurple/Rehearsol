import { useEffect, useRef, type ReactNode } from 'react'
import { X, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { money } from '@/lib/format'
import { SOL, USD, known, type Token } from '@/lib/tokens'

export function Spark() {
  return (
    <svg viewBox="0 0 28 28" fill="none" aria-hidden className="spark">
      <path
        d="M14 2Q16.5 11.5 26 14Q16.5 16.5 14 26Q11.5 16.5 2 14Q11.5 11.5 14 2Z"
        stroke="currentColor"
        strokeWidth="1.15"
        strokeLinejoin="round"
      />
      <g fill="currentColor">
        <circle cx="12" cy="14" r="1" />
        <circle cx="16" cy="14" r="1" />
      </g>
    </svg>
  )
}

export function Brand() {
  return (
    <span className="brand">
      <span className="brandIcon">
        <Spark />
      </span>
      RehearSOL
    </span>
  )
}

export function Rings() {
  return (
    <svg
      viewBox="0 0 32 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      aria-hidden
      className="rings"
    >
      <circle cx="11" cy="12" r="9" />
      <circle cx="21" cy="12" r="9" />
    </svg>
  )
}

// Keep the same monochrome mark everywhere a starter token appears.
function TokenMark({ token }: { token: Token }) {
  if (token.mint === SOL)
    return (
      <svg viewBox="0 0 40 34" fill="currentColor">
        <path d="M1 8 9 0H39L31 8ZM1 13H31L39 21H9ZM1 34 9 26H39L31 34Z" />
      </svg>
    )
  if (token.mint === USD)
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      >
        <path d="M6 4.5a9.6 9.6 0 0 0 0 15m12-15a9.6 9.6 0 0 1 0 15M12 4.8v2m0 10.4v2M15.3 9.3c-.2-3.1-6.5-3.2-6.5 0 0 3.6 6.5 1.6 6.5 5.4 0 3.3-6.4 3.1-6.6 0" />
      </svg>
    )
  switch (token.id) {
    case 'jupiter-exchange-solana':
      return (
        <svg viewBox="0 0 28 28" fill="currentColor">
          <path d="M8 3Q23 4 26 17Q29 1 8 3M4 7Q21 6 24 21Q17 10 4 7M2 12Q18 11 20 24Q14 15 2 12M2 17Q13 16 15 26Q10 20 2 17M4 22Q9 22 10 26Q6 25 4 22" />
        </svg>
      )
    case 'bonk':
      return (
        <svg
          viewBox="0 0 28 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M6 12Q6 1 9 5L12 10Q14 9 17 10L20 6Q22 5 22 14C31 27 1 28 5 16ZM16 4l1-3M23 4l2-2M25 9l2-1M11 15v.7M17 15v.7M13 18h1" />
        </svg>
      )
    case 'jito-governance-token':
      return (
        <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M12 4q2-4 4 0 2.5 6 8 8 4 2 0 4-5.5 2-8 8-2 4-4 0-2.5-6-8-8-4-2 0-4 5.5-2 8-8Z" />
        </svg>
      )
    case 'pyth-network':
      return (
        <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="2.7">
          <path d="M4 20v-7a10 10 0 1 1 10 10M8.8 26V13a5.2 5.2 0 1 1 5.2 5.2" />
        </svg>
      )
    default:
      // Keep the letter visible if the provider image is unavailable.
      return (
        <>
          {token.symbol[0]}
          {token.image && (
            <img
              src={token.image}
              alt=""
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={(event) => {
                event.currentTarget.style.display = 'none'
              }}
            />
          )}
        </>
      )
  }
}

export function TokenIcon({ token }: { token: Token }) {
  const mark = known[token.mint] ?? token
  const tint =
    mark.mint === USD ||
    mark.id === 'jito-governance-token' ||
    mark.id === 'jupiter-exchange-solana'
  return (
    <span className="coin" data-sol={token.mint === SOL} data-tint={tint} aria-hidden>
      <TokenMark token={mark} />
    </span>
  )
}

export function Balance({ value, signed = false }: { value: number; signed?: boolean }) {
  const sign = signed && Math.abs(value) >= 0.005 ? (value < 0 ? '−' : '+') : ''
  const [whole, cents] = money(Math.abs(value)).split('.')
  const dollars = whole.slice(1)
  // Long balances need a smaller display size to keep the cents on one line.
  const length = dollars.length + sign.length
  const size = length > 10 ? 'compact' : length >= 8 ? 'small' : undefined
  return (
    <span className="balance" data-size={size}>
      <span className="currency">{sign}$</span>
      {dollars}
      <span className="cents">.{cents}</span>
    </span>
  )
}

export function Change({ value }: { value: number }) {
  return (
    <span className="change">
      {value < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
      {value >= 0 ? '+' : ''}
      {value.toFixed(2)}%
    </span>
  )
}

export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = ref.current!
    // The native dialog keeps keyboard focus inside the sheet.
    node.showModal()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <section>
        <header>
          <h2>{title}</h2>
          <button className="round" aria-label="Close" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </section>
    </dialog>
  )
}
