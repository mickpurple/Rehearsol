import { ChevronDown, NotebookPen } from 'lucide-react'
import { noteLimit, reasons, type Intent, type Reason } from '@/lib/journal'

type Props = { selling: boolean; intent: Intent; onChange: (intent: Intent) => void }

export function TradeIntent({ selling, intent, onChange }: Props) {
  const options: Reason[] = selling
    ? ['profit', 'reduce', 'experiment', 'explore']
    : ['hold', 'momentum', 'dip', 'experiment', 'explore']
  return (
    <details className="intent">
      <summary>
        <NotebookPen />
        {intent.reason
          ? reasons[intent.reason]
          : intent.note?.trim()
            ? 'Trade note'
            : 'Add trade intent'}
        {!intent.reason && !intent.note?.trim() && <small>Optional</small>}
        <ChevronDown />
      </summary>
      <div role="group" aria-label="Trade intent">
        {options.map((reason) => (
          <button
            key={reason}
            aria-pressed={intent.reason === reason}
            onClick={() =>
              onChange({ ...intent, reason: intent.reason === reason ? undefined : reason })
            }
          >
            {reasons[reason]}
          </button>
        ))}
      </div>
      <textarea
        aria-label="Private trade note"
        placeholder="What are you testing?"
        maxLength={noteLimit}
        rows={2}
        value={intent.note ?? ''}
        onChange={(event) => onChange({ ...intent, note: event.target.value })}
      />
      <small>Notes stay in this browser.</small>
    </details>
  )
}
