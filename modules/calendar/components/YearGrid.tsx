import { shortDay } from '../format'
import { yearMonths } from '../grid'
import { MONTH_NAMES } from '../format'
import { dayStatus } from '../off-days'
import type { CalendarEvent, WeeklyOffRule } from '../types'

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const HOLIDAY = 'bg-[color-mix(in_srgb,var(--cal-holiday)_28%,transparent)]'
const CLOSED = 'shadow-[inset_0_0_0_1px_var(--cal-closed)]'

/**
 * The year at a glance: twelve small months with the days off marked. Also the page to print or share as the yearly
 * holiday list. Each month's name opens that month; the days off are listed under it for screen readers.
 */
export function YearGrid({
  year,
  today,
  selected,
  rules,
  events,
  onPickMonth,
}: {
  year: number
  today: string
  selected: string
  rules: readonly WeeklyOffRule[]
  events: readonly CalendarEvent[]
  onPickMonth: (month: number) => void
}) {
  return (
    <div className="border-t border-[var(--cal-line)] pt-4">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-x-6 gap-y-5">
        {yearMonths(year).map(({ month, blanks, days }) => {
          const off = days
            .map((day) => ({ day, status: dayStatus(day, rules, events) }))
            .filter(({ status }) => status.state === 'holiday' || status.state === 'closed')
          return (
            <section key={month} aria-label={MONTH_NAMES[month - 1]}>
              <button
                type="button"
                onClick={() => onPickMonth(month)}
                className="mb-1.5 block w-full cursor-pointer px-0.5 py-1 text-left text-[13px] font-semibold text-[var(--text-heading)] hover:text-[var(--cal-accent-text)]"
              >
                {MONTH_NAMES[month - 1]}
              </button>
              <div aria-hidden="true" className="grid grid-cols-7 gap-0.5 text-center">
                {LETTERS.map((letter, i) => (
                  <span key={i} className="grid h-6 place-items-center text-[11px] text-[var(--mute)]">
                    {letter}
                  </span>
                ))}
                {Array.from({ length: blanks }, (_, i) => (
                  <span key={`b${i}`} />
                ))}
                {days.map((day) => {
                  const { state } = dayStatus(day, rules, events)
                  const tone =
                    state === 'holiday'
                      ? `${HOLIDAY} font-semibold`
                      : state === 'closed'
                        ? `${CLOSED} font-semibold`
                        : state === 'half-day'
                          ? 'bg-[var(--cal-surface)]'
                          : state === 'weekly-off'
                            ? 'text-[var(--mute)]'
                            : ''
                  const mark =
                    day === today
                      ? '!bg-[var(--g1)] font-semibold !text-white'
                      : day === selected
                        ? 'underline underline-offset-4'
                        : ''
                  return (
                    <span key={day} className={`grid h-[26px] place-items-center rounded text-xs ${tone} ${mark}`}>
                      {Number(day.slice(8))}
                    </span>
                  )
                })}
              </div>
              {off.length > 0 && (
                <ul className="sr-only">
                  {off.map(({ day, status }) => (
                    <li key={day}>
                      {shortDay(day)}:{' '}
                      {status.state === 'holiday' || status.state === 'closed' ? status.event.title : ''}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )
        })}
      </div>
      {/* Plain elements, not a paragraph: each sample is the look it names, so colour is not the only signal. */}
      <div className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-xs text-[var(--mute)]">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded ${HOLIDAY}`} /> Public holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`size-3 rounded ${CLOSED}`} /> Office closed
        </span>
        <span>Faded numbers are the weekly off.</span>
      </div>
    </div>
  )
}
