import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Info } from 'lucide-react'
import { reflectionFor, type Insight, type Reflection } from '@/lib/mentor'
import { Spark } from './ui'

type Props = { insight?: Insight; warning?: boolean }

export function MentorCard({ insight, warning = false }: Props) {
  if (!insight) return null
  // A changed lesson resets the disclosure and cannot inherit the previous AI reply.
  const context = JSON.stringify(insight.context)
  return <Disclosure key={context} insight={insight} context={context} warning={warning} />
}

function Disclosure({
  insight,
  context,
  warning,
}: {
  insight: Insight
  context: string
  warning: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [reply, setReply] = useState<Reflection | null>()
  const reflection = reply === null ? reflectionFor(insight.context) : reply

  useEffect(() => {
    if (open) element.current?.scrollIntoView({ block: 'nearest' })
  }, [open])

  useEffect(() => {
    if (!open || reply !== undefined) return
    const controller = new AbortController()
    // Send only the short category list after a tap. Local facts stay visible throughout.
    fetch('/api/mentor', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: context,
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
    })
      .then(async (res) => {
        const data = res.ok ? await res.json() : null
        if (!controller.signal.aborted) setReply(data?.reflection ?? null)
      })
      .catch(() => {
        if (!controller.signal.aborted) setReply(null)
      })
    return () => controller.abort()
  }, [open, context, reply])

  return (
    <div ref={element} className={warning ? 'mentor caution' : 'mentor'}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        {warning ? <Info /> : <Spark />}
        <span>{insight.summary}</span>
        {warning && !open && !!insight.details?.length && (
          <small aria-label={insight.details.length + ' more checks'}>
            +{insight.details.length}
          </small>
        )}
        <ChevronDown />
      </button>
      {open && (
        <div className="lesson">
          {insight.details?.map((text) => (
            <p key={text}>{text}</p>
          ))}
          <div role="status">
            {reflection ? (
              <div className="lessonAnswer">
                <p>{reflection.explanation}</p>
                <strong>{reflection.question}</strong>
                {reply && <small>AI explanation · Check against your practice data</small>}
              </div>
            ) : (
              <div className="lessonLoading">
                <small>Preparing your insight…</small>
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
