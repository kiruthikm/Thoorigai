import { Fragment } from 'react'
import { agendaDays } from '../grid'
import { longDay, monthLabel, rangeText, WEEKDAY_SHORT } from '../format'
import { isoWeekday } from '../off-days'
import { entryMeta, entryTitle } from '../items'
import type { CalendarItem } from '../types'
import { EntryMark } from './Entry'

/** What is ahead, day by day: holidays, closures, leave, events and batches starting and ending. */
export function AgendaList({
  date,
  today,
  items,
  onSelect,
}: {
  date: string
  today: string
  items: CalendarItem[]
  onSelect: (date: string) => void
}) {
  const days = agendaDays(date, today, items)

  if (days.length === 0) {
    return (
      <p className="border-t border-[var(--cal-line)] px-4 py-4 text-[13px] text-[var(--mute)]">No events scheduled.</p>
    )
  }

  return (
    <ol className="border-t border-[var(--cal-line)]">
      {days.map(({ day, rows }, index) => (
        <Fragment key={day}>
          {index > 0 && days[index - 1].day.slice(0, 7) !== day.slice(0, 7) && (
            <li className="border-b border-[var(--cal-line)] px-4 pb-1.5 pt-5 text-[13px] font-semibold text-[var(--text-heading)]">
              {monthLabel(day)}
            </li>
          )}
          <li className="flex gap-3 border-b border-[var(--cal-line)] px-4 py-1.5 last:border-b-0">
            <span
              className={`flex w-16 shrink-0 gap-1.5 py-1.5 text-[13px] ${
                day === today ? 'font-semibold text-[var(--cal-accent-text)]' : 'text-[var(--mute)]'
              }`}
            >
              <span aria-hidden="true">{WEEKDAY_SHORT[isoWeekday(day) - 1]}</span>
              <span aria-hidden="true">{Number(day.slice(8))}</span>
              <span className="sr-only">{longDay(day)}</span>
            </span>
            <ul className="min-w-0 flex-1">
              {rows.map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    onClick={() => onSelect(day)}
                    className="flex min-h-8 w-full min-w-0 cursor-pointer items-baseline gap-2.5 rounded px-2 py-1.5 text-left hover:bg-[var(--cal-hover)]"
                  >
                    <EntryMark item={item} size={8} />
                    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
                      <span className="break-words text-[13px] font-medium text-[var(--text)]">{entryTitle(item)}</span>
                      <span className="text-xs text-[var(--mute)]">
                        {[entryMeta(item), rangeText(item)].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </li>
        </Fragment>
      ))}
    </ol>
  )
}
