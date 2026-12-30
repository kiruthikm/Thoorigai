'use client'

import { useMemo, useRef, type KeyboardEvent } from 'react'
import { assignLanes, barsOn, itemsOn, keyTarget, monthGrid, type BarPart } from '../grid'
import { longDay, MONTH_NAMES, monthLabel, WEEKDAY_FULL, WEEKDAY_SHORT } from '../format'
import { entryTooltip } from '../items'
import type { DayStatus } from '../off-days'
import type { CalendarItem } from '../types'
import { EntryLine, EntryMark, kindVar, washOf } from './Entry'
import { KindShape } from './KindShape'
import { useSlide, type Slide } from './useSlide'

/** Most rows of entries a day draws; the rest are "+N more", listed in full when the day is opened. */
const SHOWN_LANES = 3

function Bar({ part }: { part: BarPart }) {
  const { item, label, joinsLeft, joinsRight } = part
  return (
    <span
      // The whole title, what it is and when, for a row too narrow to say it.
      title={entryTooltip(item)}
      className={`${washOf(item)} flex h-5 shrink-0 items-center gap-1.5 overflow-hidden whitespace-nowrap px-1.5 text-xs ${
        joinsLeft ? '-ml-1' : 'rounded-l'
      } ${joinsRight ? '-mr-[5px]' : 'rounded-r'}`}
      style={kindVar(item)}
    >
      {label && <EntryMark item={item} />}
      {label && <EntryLine item={item} />}
    </span>
  )
}

/** What a day off is called for a screen reader; the grid shows it as a shaded cell. */
function offText(status: DayStatus): string {
  if (status.state === 'weekly-off') return 'weekly off'
  if (status.state === 'holiday') return 'public holiday'
  if (status.state === 'closed') return 'office closed'
  return status.state === 'half-day' ? 'half day' : ''
}

/**
 * The month as a grid of days: one tab stop, arrow keys move by a day or a week, Home and End to the ends of the
 * week, Page Up and Page Down by a month and with Shift by a year (the W3C date grid pattern). A multi-day entry is
 * one bar that keeps its row across the days. Every week is the same height, and the weeks share any room there is
 * to spare. Phones get the day number and a few shapes: tap a day for the details.
 */
export function MonthGrid({
  date,
  today,
  items,
  showSelection,
  statusOf,
  onSelect,
  onMove,
  slide,
}: {
  /** The current day: it decides the month shown and holds the one tab stop. */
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
  /** Set each time the month changes, so the new one slides in from its side. */
  slide?: Slide | null
}) {
  const weeks = useMemo(() => monthGrid(date), [date])
  const gridRef = useRef<HTMLDivElement>(null)
  useSlide(gridRef, slide)
  const firstShown = weeks[0][0]
  const lastShown = weeks[weeks.length - 1][6]
  const month = date.slice(0, 7)
  const lanes = useMemo(
    () => assignLanes(items.filter((item) => item.start <= lastShown && item.end >= firstShown)),
    [items, firstShown, lastShown],
  )

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const next = keyTarget(event.key, event.shiftKey, date)
    if (!next) return
    event.preventDefault()
    onMove(next)
  }

  return (
    <div
      ref={gridRef}
      role="grid"
      aria-label={monthLabel(date)}
      aria-describedby="calendar-keys"
      className="flex flex-1 flex-col overflow-hidden rounded-b-[13px] border-t border-[var(--cal-line)]"
    >
      <div role="row" className="grid grid-cols-7">
        {WEEKDAY_SHORT.map((short, index) => (
          <div
            key={short}
            role="columnheader"
            aria-label={WEEKDAY_FULL[index]}
            className="border-b border-r border-[var(--cal-line)] px-2 py-1.5 last:border-r-0 text-left text-xs font-medium text-[var(--mute)]"
          >
            <span aria-hidden="true">{short}</span>
          </div>
        ))}
      </div>
      <div role="rowgroup" className="grid flex-1 auto-rows-[minmax(3.5rem,1fr)] sm:auto-rows-[minmax(7.25rem,1fr)]">
        {weeks.map((week) => (
          <div key={week[0]} role="row" className="grid grid-cols-7 last:[&_button]:border-b-0">
            {week.map((day) => {
              const inMonth = day.startsWith(month)
              const status = statusOf(day)
              const here = itemsOn(day, items)
              const bars = inMonth ? barsOn(day, items, lanes, SHOWN_LANES) : { slots: [], more: 0 }
              const current = day === date
              const selected = current && showSelection
              const isToday = day === today
              const off = inMonth && status.state !== 'working' && status.state !== 'half-day'
              const label = [
                longDay(day),
                isToday ? 'today' : '',
                inMonth ? offText(status) : '',
                ...(inMonth ? here.map((item) => item.title) : []),
              ]
                .filter(Boolean)
                .join(', ')
              const dayNumber = Number(day.slice(8))
              return (
                <div
                  key={day}
                  role="gridcell"
                  aria-selected={current}
                  className="flex min-w-0 last:[&>button]:border-r-0"
                >
                  <button
                    type="button"
                    data-date={day}
                    data-selected={selected || undefined}
                    tabIndex={current ? 0 : -1}
                    aria-current={isToday ? 'date' : undefined}
                    onClick={() => onSelect(day)}
                    onKeyDown={onKeyDown}
                    className={`relative flex min-w-0 flex-1 cursor-pointer flex-col items-stretch gap-0.5 border-b border-r border-[var(--cal-line)] p-1 text-left hover:bg-[var(--cal-hover)] focus-visible:!-outline-offset-2 ${
                      day < today ? 'cal-past' : 'text-[var(--text)]'
                    } ${
                      selected
                        ? 'bg-[var(--cal-surface)] shadow-[inset_0_0_0_1px_var(--cal-select-line)]'
                        : off
                          ? 'bg-[var(--cal-surface)]'
                          : ''
                    }`}
                  >
                    {/* What is drawn below is short, so this names the whole day for screen readers. */}
                    <span className="sr-only">{label}</span>
                    <span
                      aria-hidden="true"
                      className={`mb-0.5 flex h-[22px] items-center self-start rounded-full px-1 text-xs font-medium ${
                        isToday
                          ? 'min-w-[22px] justify-center bg-[var(--g1)] font-semibold text-white'
                          : inMonth
                            ? ''
                            : 'text-[var(--mute)]'
                      }`}
                    >
                      {dayNumber === 1 && !inMonth
                        ? `${MONTH_NAMES[Number(day.slice(5, 7)) - 1].slice(0, 3)} 1`
                        : dayNumber}
                    </span>

                    {/* Wider screens: the rows, each keeping its place across the days. */}
                    <span aria-hidden="true" className="hidden flex-col gap-0.5 sm:flex">
                      {bars.slots.map((part, lane) =>
                        part ? (
                          <Bar key={part.item.key} part={part} />
                        ) : (
                          <span key={`gap-${lane}`} aria-hidden="true" className="h-5 shrink-0" />
                        ),
                      )}
                      {bars.more > 0 && (
                        <span className="px-1.5 text-xs font-medium text-[var(--mute)]">+{bars.more} more</span>
                      )}
                    </span>
                    {/* Phones: a shape for each kind of entry; tap the day for the names. */}
                    {inMonth && here.length > 0 && (
                      <span aria-hidden="true" className="flex flex-wrap items-center gap-1 px-0.5 sm:hidden">
                        {[...new Set(here.map((item) => item.kind))].map((kind) => (
                          <KindShape key={kind} kind={kind} />
                        ))}
                        {here.length > 1 && <span className="text-[10px] text-[var(--mute)]">{here.length}</span>}
                      </span>
                    )}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
