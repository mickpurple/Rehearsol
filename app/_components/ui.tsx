import { useEffect, useRef, type ReactNode } from 'react'
import { X, ArrowUpRight, ArrowDownRight } from 'lucide-react'
import { money } from '@/lib/format'
import { SOL, USD, core, type Token } from '@/lib/tokens'

export function Brand() {
  return (
    <span className="brand">
      <svg width="34" height="30" viewBox="0 0 50 42" aria-hidden>
        <g transform="rotate(-45 25 21)" fill="none" stroke="currentColor" strokeWidth="5.5">
          <rect x="5" y="9" rx="7.5" width="28" height="15" />
          <rect x="17" y="18" rx="7.5" width="28" height="15" />
        </g>
      </svg>
      RehearSOL
    </span>
  )
}

export function Rings() {
  return (
    <span aria-hidden className="rings">
      <i />
      <i />
    </span>
  )
}

// Prefer the built-in icons. Remote images can fail to load.
export function TokenIcon({ token }: { token: Token }) {
  const i = core.findIndex((c) => c.mint === token.mint)
  return (
    <span className={'coin coin' + i} aria-hidden>
      {token.mint === SOL ? (
        <svg width="70%" viewBox="0 0 40 34">
          <defs>
            <linearGradient id="solfill" x1="0%" x2="40%" y1="90%" y2="0%">
              <stop stopColor="#a446ff" />
              <stop offset="1" stopColor="#04f9ac" />
            </linearGradient>
          </defs>
          <path fill="url(#solfill)" d="M1 8 9 0H39L31 8ZM1 13H31L39 21H9ZM1 34 9 26H39L31 34Z" />
        </svg>
      ) : token.mint === USD ? (
        '$'
      ) : i === 1 ? (
        ''
      ) : token.image ? (
        <>
          {token.symbol[0]}
          <img
            src={token.image}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={(e) => {
              e.currentTarget.style.display = 'none'
            }}
          />
        </>
      ) : i === 2 ? (
        '🐕'
      ) : i === 3 ? (
        'J'
      ) : i === 4 ? (
        'P'
      ) : (
        token.symbol[0]
      )}
    </span>
  )
}

export function Balance({ value }: { value: number }) {
  const [whole, cents] = money(value).split('.')
  return (
    <div className={'balance' + (whole.length >= 8 ? ' small' : '')}>
      {whole}
      <span>.{cents}</span>
    </div>
  )
}

export function Change({ value, label }: { value: number; label?: string }) {
  return (
    <span className={'change ' + (value < 0 ? 'down' : 'up')}>
      {value < 0 ? <ArrowDownRight /> : <ArrowUpRight />}
      {label || (value >= 0 ? '+' : '') + value.toFixed(2) + '%'}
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
