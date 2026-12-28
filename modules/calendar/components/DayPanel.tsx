import Link from 'next/link'
import { Pencil, Plus, Trash2, X } from 'lucide-react'
import { longDay, rangeText } from '../format'
import { entryMeta, entryTitle } from '../items'
import type { DayStatus } from '../off-days'
import type { CalendarItem } from '../types'
import { EntryMark } from './Entry'

const STATUS: Record<DayStatus['state'], string> = {
  working: 'Working day',
  'weekly-off': 'Weekly off',
  holiday: 'Public holiday',
  closed: 'Office closed',
  'half-day': 'Half day',
}

/** What is on the selected day, whether the team works, and (for admins and moderators) the buttons to change it. */
export function DayPanel({
  date,
  today,
  items,
  status,
  canEdit,
  canEditLeave,
  updatesHref,
  onClose,
  onAdd,
  onEdit,
  onDelete,
}: {
  date: string
  today: string
  /** Everything on this day, whatever the filters show. */
  items: CalendarItem[]
  status: DayStatus
  canEdit: boolean
  /** Leave is for admins to add, change and remove. */
  canEditLeave: boolean
  /** Where this day's daily updates are read; null when there is nothing to read (a coming day, a day off). */
  updatesHref: string | null
  onClose: () => void
  onAdd: () => void
  onEdit: (item: CalendarItem) => void
  onDelete: (item: CalendarItem) => void
}) {
  return (
    <section aria-labelledby="day-panel-title">
      <div className="flex items-start justify-between gap-2">
        <h2 id="day-panel-title" className="pt-1 text-[15px] font-semibold text-[var(--text-heading)]">
          {longDay(date)}
        </h2>
        <button type="button" onClick={onClose} aria-label="Close day details" className="cal-control shrink-0">
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="text-[13px] text-[var(--mute)]">
        {date === today ? 'Today · ' : ''}
        {STATUS[status.state]}
      </div>

      {items.length === 0 ? (
        <div className="mt-4 border-t border-[var(--cal-line)] py-3 text-[13px] text-[var(--mute)]">
          No events scheduled.
        </div>
      ) : (
        <ul className="mt-4 border-t border-[var(--cal-line)]">
          {items.map((item) => (
            <li key={item.key} className="flex items-start gap-2.5 border-b border-[var(--cal-line)] py-2.5">
              <span className="mt-[6px] flex">
                <EntryMark item={item} size={8} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="break-words text-[13px] font-medium text-[var(--text)]">{entryTitle(item)}</span>
                <span className="text-xs text-[var(--mute)]">
                  {[entryMeta(item), rangeText(item)].filter(Boolean).join(' · ')}
                </span>
                {item.note && <span className="break-words text-xs text-[var(--text)]">{item.note}</span>}
              </span>
              {canEdit && item.eventId && (item.kind !== 'leave' || canEditLeave) && (
                <span className="flex shrink-0">
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    aria-label={`Edit ${item.title}`}
                    className="cal-control !text-[var(--mute)]"
                  >
                    <Pencil size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    aria-label={`Delete ${item.title}`}
                    className="cal-control !text-[var(--mute)]"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-2 flex flex-col items-start">
        {canEdit && (
          <button type="button" onClick={onAdd} className="cal-control -ml-2 gap-1.5 px-2">
            <Plus size={14} aria-hidden="true" /> Add event
          </button>
        )}
        {updatesHref && (
          <Link
            href={updatesHref}
            className="inline-flex min-h-8 items-center text-[13px] font-medium text-[var(--cal-accent-text)] underline-offset-4 hover:underline"
          >
            Open daily updates
          </Link>
        )}
      </div>
    </section>
  )
}
