import { CalendarOff, Check, Minus, Palmtree, PencilLine } from 'lucide-react'
import { formatIndiaDate } from '@/lib/dates'
import { NO_WORKING_CALENDAR, leaveOn, offDayLabel, offDayOn, type WorkingCalendar } from '@/modules/calendar/working'
import { workingWeek } from '../days'
import type { DailyUpdate } from '../types'
import { CARD } from './styles'

type State = 'posted' | 'leave' | 'off' | 'today' | 'missed' | 'ahead'

const STATES: Record<State, { label: string; tone: string; icon: React.ReactNode }> = {
  posted: { label: 'Posted', tone: 'text-emerald-700', icon: <Check size={14} /> },
  leave: { label: 'Leave', tone: 'text-sky-700', icon: <Palmtree size={14} /> },
  // The label is replaced by the kind of day off ("Holiday", "Office closed").
  off: { label: 'Day off', tone: 'text-[var(--mute)]', icon: <CalendarOff size={14} /> },
  today: { label: 'To post', tone: 'text-amber-700', icon: <PencilLine size={14} /> },
  missed: { label: 'Missed', tone: 'text-[var(--mute)]', icon: <Minus size={14} /> },
  ahead: { label: 'Ahead', tone: 'text-[var(--mute)]', icon: null },
}

/**
 * One slim row, your own Monday to Saturday: which days are in, and which are still open. A holiday or closure, and a day the
 * calendar has you on leave, is not a day you owe an update for.
 */
export function MyWeek({
  today,
  updates,
  userId,
  working = NO_WORKING_CALENDAR,
}: {
  today: string
  updates: DailyUpdate[]
  /** Whose week this is, to find their leave on the calendar. */
  userId: string
  working?: WorkingCalendar
}) {
  const byDate = new Map(updates.map((u) => [u.workDate, u]))
  const days = workingWeek(today)
  const awayOn = (day: string) => leaveOn(working, day).includes(userId)
  const owed = (day: string) => day <= today && !offDayOn(working, day) && !awayOn(day)
  const due = days.filter(owed)
  const done = due.filter((day) => byDate.has(day)).length

  const stateOf = (day: string): State => {
    const update = byDate.get(day)
    if (update) return update.status === 'leave' ? 'leave' : 'posted'
    if (awayOn(day)) return 'leave'
    if (offDayOn(working, day)) return 'off'
    if (day > today) return 'ahead'
    return day === today ? 'today' : 'missed'
  }

  return (
    <section
      aria-labelledby="my-week-heading"
      className={`${CARD} flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:px-5`}
    >
      <div className="flex w-full items-baseline justify-between gap-3 lg:w-auto lg:flex-col lg:gap-0">
        <h2 id="my-week-heading" className="text-sm font-bold text-[var(--text-heading)]">
          This week
        </h2>
        <span className="text-xs text-[var(--mute)]">
          {done} of {due.length} {due.length === 1 ? 'day' : 'days'} in
        </span>
      </div>
      <ol className="grid min-w-0 flex-1 grid-cols-3 gap-x-3 gap-y-2 sm:grid-cols-6">
        {days.map((day) => {
          const kind = stateOf(day)
          const state = STATES[kind]
          const off = kind === 'off' ? offDayOn(working, day) : null
          // "Mon, 14 Dec 2026" → "Mon 14"
          const [weekday, date] = formatIndiaDate(day, { weekday: true }).split(/,? /)
          return (
            <li
              key={day}
              aria-current={day === today ? 'date' : undefined}
              title={off?.title ?? undefined}
              className={`min-w-0 border-l-2 py-0.5 pl-3 ${day === today ? '!border-[var(--g1)]' : ''}`}
            >
              <span
                className={`block text-[13px] ${day === today ? 'font-extrabold text-[var(--text-heading)]' : 'font-semibold text-[var(--text)]'}`}
              >
                {weekday} {date}
              </span>
              <span className={`flex items-center gap-1 text-xs font-medium ${state.tone}`}>
                {state.icon && <span aria-hidden="true">{state.icon}</span>}
                {off ? offDayLabel(off) : state.label}
                {off?.title && <span className="sr-only">: {off.title}</span>}
              </span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
