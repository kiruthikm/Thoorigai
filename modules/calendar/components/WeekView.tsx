'use client'

import { useRef, type KeyboardEvent } from 'react'
import { itemsOn, weekDays, weekKeyTarget } from '../grid'
import { MONTH_NAMES, WEEKDAY_SHORT, weekLabel } from '../format'
import type { DayStatus } from '../off-days'
import type { CalendarItem } from '../types'
import { Entry } from './Entry'
import { useSlide, type Slide } from './useSlide'

/**
 * The week as seven days. Each day's header is the button that selects it (one tab stop, the arrows move by a day or
 * a week, Page Up and Page Down by a week) and the day's entries sit under it. From 1024 pixels wide the days are
 * columns; on a narrower screen each day is a row. The page scrolls; the week never does on its own.
 */
export function WeekView({
  date,
  today,
  items,
  showSelection,
  statusOf,
  onSelect,
  onMove,
  slide,
}: {
  /** The current day: it decides the week shown and holds the one tab stop. */
  date: string
  today: string
  /** What the filters let through. */
  items: CalendarItem[]
  /** Outline the current day: only while its details are open. */
  showSelection: boolean
  statusOf: (date: string) => DayStatus
  onSelect: (date: string) => void
  /** Called with where the keyboard wants the focus to go. */
  onMove: (next: string) => void
  slide?: Slide | null
}) {
  const root = useRef<HTMLDivElement>(null)
  useSlide(root, slide)

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = weekKeyTarget(event.key, event.shiftKey, date)
    if (!next) return
    event.preventDefault()
    onMove(next)
  }

  return (
    <div
      ref={root}
      role="group"
      aria-label={`Week of ${weekLabel(date)}`}
      aria-describedby="calendar-keys"
      className="grid flex-1 grid-cols-1 overflow-hidden rounded-b-[13px] border-t border-[var(--cal-line)] lg:grid-cols-7"
    >
      {weekDays(date).map((day, index) => {
        const status = statusOf(day)
        const selected = day === date && showSelection
        const isToday = day === today
        const off = status.state !== 'working' && status.state !== 'half-day'
        const here = itemsOn(day, items)
        const label = [
          // Starts with the words on the button, so asking for it by voice works.
          `${WEEKDAY_SHORT[index]} ${Number(day.slice(8))} ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`,
          isToday ? 'today' : '',
          status.state === 'weekly-off' ? 'weekly off' : '',
          status.state === 'half-day' ? 'half day' : '',
          here.length ? `${here.length} ${here.length === 1 ? 'entry' : 'entries'}` : 'nothing scheduled',
        ]
          .filter(Boolean)
          .join(', ')
        return (
          <section
            key={day}
            className={`flex min-w-0 border-b border-[var(--cal-line)] last:border-0 lg:border-b-0 lg:border-r lg:min-h-64 lg:flex-col ${day < today ? 'cal-past' : ''} ${
              selected
                ? 'bg-[var(--cal-surface)] shadow-[inset_0_0_0_1px_var(--cal-select-line)]'
                : off
                  ? 'bg-[var(--cal-surface)]'
                  : ''
            }`}
          >
            <button
              type="button"
              data-date={day}
              data-selected={selected || undefined}
              tabIndex={day === date ? 0 : -1}
              aria-pressed={day === date}
              aria-current={isToday ? 'date' : undefined}
              aria-label={label}
              onClick={() => onSelect(day)}
              onKeyDown={onKeyDown}
              className="flex min-h-11 w-20 shrink-0 cursor-pointer items-center gap-1.5 p-2 text-left text-xs font-medium text-[var(--mute)] hover:bg-[var(--cal-hover)] focus-visible:!-outline-offset-2 lg:w-auto"
            >
              {WEEKDAY_SHORT[index]}{' '}
              <span
                className={`grid h-[22px] min-w-[22px] place-items-center rounded-full px-1 ${
                  isToday ? 'bg-[var(--g1)] font-semibold text-white' : day < today ? '' : 'text-[var(--text)]'
                }`}
              >
                {Number(day.slice(8))}
              </span>
            </button>
            {here.length > 0 && (
              <ul className="flex min-w-0 flex-1 flex-col gap-0.5 p-1 lg:flex-none">
                {here.map((item) => (
                  <Entry key={item.key} item={item} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}
