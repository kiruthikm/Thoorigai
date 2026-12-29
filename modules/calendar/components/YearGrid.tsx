import type { KeyboardEvent } from 'react'
import { longDay, MONTH_NAMES } from '../format'
import { keyTarget, yearMonths } from '../grid'
import { dayStatus, type DayStatus } from '../off-days'
import type { CalendarEvent, CalendarItem, WeeklyOffRule } from '../types'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const HOLIDAY = 'bg-[color-mix(in_srgb,var(--cal-holiday)_28%,transparent)]'
const CLOSED = 'shadow-[inset_0_0_0_1px_var(--cal-closed)]'
const DOT = 'size-1 rounded-full bg-[var(--cal-leave)]'

/** What a day off is, with its name, for the tooltip and a screen reader. */
function offText(status: DayStatus): string {
  if (status.state === 'holiday') return `public holiday, ${status.event.title}`
  if (status.state === 'closed') return `office closed, ${status.event.title}`
  if (status.state === 'half-day') return 'half day'
  return status.state === 'weekly-off' ? 'weekly off' : ''
}

/** Days with leave, an event or a batch starting or ending: the ones that get a dot. */
function busyDays(days: readonly string[], items: readonly CalendarItem[]): Map<string, number> {
  const others = items.filter((item) => item.kind !== 'holiday' && item.kind !== 'closed')
  const counts = new Map<string, number>()
  for (const day of days) {
    const count = others.filter((item) => item.start <= day && day <= item.end).length
    if (count) counts.set(day, count)
  }
  return counts
}

/**
 * The year at a glance: twelve small months with the days off marked. Every day opens its details, and each month's
 * name opens that month. One tab stop for the days; the arrow keys then move as they do in the month. The columns
 * follow the room the calendar has (always a divisor of twelve, so the rows are even), and the same number
 * fits when a day's details are open beside it, so opening a day does not move the months.
 */
export function YearGrid({
  year,
  today,
  selected,
  showSelection,
  rules,
  events,
  items,
  onSelect,
  onMove,
  onPickMonth,
}: {
  year: number
  today: string
  /** The current day: it holds the one tab stop. */
  selected: string
  /** Outline the current day: only while its details are open. */
  showSelection: boolean
  rules: readonly WeeklyOffRule[]
  events: readonly CalendarEvent[]
  items: readonly CalendarItem[]
  onSelect: (date: string) => void
  /** Called with where the keyboard wants the focus to go. */
  onMove: (next: string) => void
  onPickMonth: (month: number) => void
}) {
  const months = yearMonths(year)
  const busy = busyDays(
    months.flatMap((month) => month.days),
    items,
  )

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = keyTarget(event.key, event.shiftKey, selected)
    if (!next) return
    event.preventDefault()
    onMove(next)
  }

  return (
    <div
      role="group"
      aria-label={`Days of ${year}`}
      aria-describedby="calendar-keys"
      className="@container border-t border-[var(--cal-line)] p-4 sm:p-5"
    >
      <div className="grid grid-cols-1 gap-x-5 gap-y-5 @min-[26rem]:grid-cols-2 @min-[36rem]:grid-cols-3 @min-[46rem]:grid-cols-4 @min-[60rem]:gap-x-8">
        {months.map(({ month, blanks, days }) => (
          <section key={month} aria-label={MONTH_NAMES[month - 1]} className="min-w-0">
            <button
              type="button"
              onClick={() => onPickMonth(month)}
              className="mb-1 cursor-pointer rounded-md px-1.5 py-1 text-left text-sm font-bold text-[var(--text-heading)] hover:text-[var(--cal-accent-text)]"
            >
              {MONTH_NAMES[month - 1]}
            </button>
            <div className="grid grid-cols-7 text-center">
              {LETTERS.map((letter, i) => (
                <span key={i} aria-hidden="true" className="grid h-6 place-items-center text-[11px] text-[var(--mute)]">
                  {letter}
                </span>
              ))}
              {Array.from({ length: blanks }, (_, i) => (
                <span key={`b${i}`} aria-hidden="true" />
              ))}
              {days.map((day) => {
                const status = dayStatus(day, rules, events)
                const count = busy.get(day) ?? 0
                const isToday = day === today
                const chosen = day === selected && showSelection
                const off = offText(status)
                const tone = isToday
                  ? 'bg-[var(--g1)] font-semibold text-white'
                  : status.state === 'holiday'
                    ? `${HOLIDAY} font-semibold`
                    : status.state === 'closed'
                      ? `${CLOSED} font-semibold`
                      : status.state === 'half-day'
                        ? 'bg-[var(--cal-hover)]'
                        : status.state === 'weekly-off'
                          ? 'text-[var(--mute)]'
                          : ''
                return (
                  <button
                    key={day}
                    type="button"
                    data-date={day}
                    data-selected={chosen || undefined}
                    tabIndex={day === selected ? 0 : -1}
                    aria-current={isToday ? 'date' : undefined}
                    aria-label={[
                      longDay(day),
                      isToday ? 'today' : '',
                      off,
                      count ? `${count} ${count === 1 ? 'entry' : 'entries'}` : '',
                    ]
                      .filter(Boolean)
                      .join(', ')}
                    title={status.state === 'holiday' || status.state === 'closed' ? status.event.title : undefined}
                    onClick={() => onSelect(day)}
                    onKeyDown={onKeyDown}
                    className="group grid h-8 cursor-pointer pointer-coarse:h-11 place-items-center text-[13px] tabular-nums text-[var(--text)]"
                  >
                    <span
                      className={`relative grid aspect-square w-full max-w-[30px] place-items-center rounded-full ${tone} ${
                        tone.startsWith('bg-') ? 'group-hover:brightness-110' : 'group-hover:bg-[var(--cal-hover)]'
                      } ${chosen ? 'outline-2 outline-offset-1 outline-[var(--cal-select-line)]' : ''}`}
                    >
                      {Number(day.slice(8))}
                      {count > 0 && <span className={`absolute bottom-[8%] ${DOT} ${isToday ? '!bg-white' : ''}`} />}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>
      {/* Plain elements, not a paragraph: each sample is the look it names, so colour is not the only signal. */}
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-[var(--cal-line)] pt-4 text-xs text-[var(--mute)]">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded-full ${HOLIDAY}`} /> Public holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded-full ${CLOSED}`} /> Office closed
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={DOT} /> Leave, event or batch
        </span>
        <span>Faded numbers are the weekly off.</span>
      </div>
    </div>
  )
}
