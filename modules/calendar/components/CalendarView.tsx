'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import '../calendar.css'
import { addDaysIso } from '@/lib/dates'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { sendCalendar } from '../client'
import { blankForm, formFromItem, type EventForm } from '../form'
import { monthLabel, plural, weekLabel } from '../format'
import { daysInMonth, isoOf, itemsOn, monthStart, shiftMonth, weekStart } from '../grid'
import { buildItems, groupBatches } from '../items'
import { KIND_ORDER, KINDS } from '../kinds'
import { dayStatus, workingDaysBetween } from '../off-days'
import type { CalendarData, CalendarItem, CalendarItemKind, CalendarKind, CalendarPerson } from '../types'
import { AgendaList } from './AgendaList'
import { CalendarSearch } from './CalendarSearch'
import { GlideHighlight } from '@/components/shared/GlideHighlight'
import { DayPanel } from './DayPanel'
import { DayInspector } from './DayInspector'
import { EventDialog } from './EventDialog'
import { KindShape } from './KindShape'
import { MonthGrid } from './MonthGrid'
import type { Slide } from './useSlide'
import { WeekView } from './WeekView'
import { YearGrid } from './YearGrid'

export type CalendarViewMode = 'month' | 'week' | 'agenda' | 'year'

const VIEWS: readonly { id: CalendarViewMode; label: string }[] = [
  { id: 'month', label: 'Month' },
  { id: 'week', label: 'Week' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'year', label: 'Year' },
]

// What the arrows move by, which is what a screen reader should hear on them.
const STEP_NAME: Record<CalendarViewMode, string> = { month: 'month', week: 'week', agenda: 'month', year: 'year' }

const PHONE = '(max-width: 639px)'
/** Below this the day's details open over the calendar, as a drawer or (on a phone) a sheet. */
const NARROW = '(max-width: 1279px)'
/** The year needs more room to keep its four months across with the details beside it. */
const NARROW_YEAR = '(max-width: 1439px)'

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia?.(query)
      list?.addEventListener('change', onChange)
      return () => list?.removeEventListener('change', onChange)
    },
    () => window.matchMedia?.(query).matches ?? false,
    () => false,
  )
}

/**
 * Where the focus goes, and whether the day's details stay open, after the page loads the next year's data. Moving
 * across New Year loads another year from the server; the page is replaced, so the new one picks these up from here.
 */
let pendingFocus: string | null = null
let pendingOpen: boolean | null = null

/**
 * The team calendar. The server hands over one year of data, so moving between months and views is instant;
 * going into another year loads that year. Month, Week, Agenda and Year show the same entries.
 */
export function CalendarView({
  data,
  year,
  today,
  initialDate,
  initialView,
  initialOpen = false,
  viewChosen = true,
  canEdit,
  isManager,
  canManageLeave,
  leaveWaiting = 0,
  people,
}: {
  data: CalendarData
  /** The year the data covers (a few days either side). */
  year: number
  today: string
  initialDate: string
  initialView: CalendarViewMode
  /** The address names a day, so its details start open. */
  initialOpen?: boolean
  /** The address names a view. When it does not, a phone starts on the agenda. */
  viewChosen?: boolean
  /** Admins and moderators add, change and delete entries. */
  canEdit: boolean
  /** Admins and moderators read everyone's daily updates. */
  isManager: boolean
  /** Admins answer leave requests, and so are the ones who put leave on the calendar. */
  canManageLeave: boolean
  /** How many leave requests wait for this person to answer. */
  leaveWaiting?: number
  people: CalendarPerson[]
}) {
  const router = useRouter()
  const waiting = leaveWaiting > 0 ? ` (${leaveWaiting})` : ''
  const [date, setDate] = useState(initialDate)
  const [view, setView] = useState<CalendarViewMode>(initialView)
  const [open, setOpen] = useState(() => pendingOpen ?? initialOpen)
  const [layers, setLayers] = useState<Record<CalendarItemKind, boolean>>({
    holiday: true,
    closed: true,
    leave: true,
    event: true,
    batch: true,
  })
  const [form, setForm] = useState<EventForm | null>(null)
  const [removing, setRemoving] = useState<CalendarItem | null>(null)
  const [removeError, setRemoveError] = useState('')
  const focusRequest = useRef<string | null>(null)
  // Which way the month or week just moved, so the new one slides in from that side. Null until someone moves.
  const [slide, setSlide] = useState<Slide | null>(null)
  const slides = useRef(0)
  const narrow = useMedia(view === 'year' ? NARROW_YEAR : NARROW)

  useEffect(() => {
    pendingOpen = null
    if (!viewChosen && window.matchMedia?.(PHONE).matches) setView('agenda')
  }, [viewChosen])

  const items = useMemo(() => buildItems(data), [data])
  const visible = useMemo(() => items.filter((item) => layers[item.kind]), [items, layers])
  const rows = useMemo(() => groupBatches(visible), [visible])
  const statusOf = (day: string) => dayStatus(day, data.weeklyOff, data.events)

  // Hand the focus to the day the keyboard moved to, once it has been drawn.
  useEffect(() => {
    const target = focusRequest.current ?? pendingFocus
    if (!target) return
    focusRequest.current = null
    pendingFocus = null
    document.querySelector<HTMLElement>(`[data-date="${target}"]`)?.focus()
  })

  const moveTo = (next: string, focus = false) => {
    if (next < '2020-01-01' || next > '2100-12-31') return
    if (Number(next.slice(0, 4)) !== year) {
      pendingFocus = focus ? next : null
      pendingOpen = open
      router.push(`/calendar?date=${next}&view=${view}`, { scroll: false })
      return
    }
    focusRequest.current = focus ? next : null
    if (view === 'month' || view === 'week') {
      const periodOf = (day: string) => (view === 'week' ? weekStart(day) : day.slice(0, 7))
      const before = periodOf(date)
      const after = periodOf(next)
      setSlide(before === after ? null : { dir: after > before ? 'next' : 'prev', id: (slides.current += 1) })
    }
    setDate(next)
  }

  const openDay = (day: string, focus = false) => {
    setOpen(true)
    moveTo(day, focus)
  }

  const closeDay = () => {
    setOpen(false)
    // The drawer hands the focus back itself; beside the calendar it goes to the day that was open.
    if (!narrow) focusRequest.current = date
  }

  const go = (step: number) => {
    if (view === 'year') return moveTo(shiftMonth(date, 12 * step))
    if (view === 'week') return moveTo(addDaysIso(date, 7 * step))
    const first = shiftMonth(monthStart(date), step)
    moveTo(today.startsWith(first.slice(0, 7)) ? today : first)
  }

  const pickMonth = (month: number) => {
    const first = isoOf(year, month, 1)
    setView('month')
    setSlide(null)
    moveTo(today.startsWith(first.slice(0, 7)) ? today : first)
  }

  const toggleLayer = (kind: CalendarItemKind) => setLayers((current) => ({ ...current, [kind]: !current[kind] }))

  const status = statusOf(date)
  const worked = status.state === 'working' || status.state === 'half-day'
  const updatesHref = !worked
    ? null
    : isManager
      ? date <= today
        ? `/daily-updates?view=team&date=${date}`
        : null
      : date === today
        ? '/daily-updates'
        : null

  const shown = view === 'year' ? date.slice(0, 4) : view === 'week' ? weekLabel(date) : monthLabel(date)
  // Said only about the month we are in: how much of it is still to be worked.
  const daysLeft =
    view !== 'year' && view !== 'week' && date.slice(0, 7) === today.slice(0, 7)
      ? workingDaysBetween(
          today,
          isoOf(
            Number(today.slice(0, 4)),
            Number(today.slice(5, 7)),
            daysInMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7))),
          ),
          data.weeklyOff,
          data.events,
        )
      : null

  const confirmRemove = async () => {
    if (!removing?.eventId) return
    const failure = await sendCalendar('DELETE', undefined, 'Could not remove it.', `?id=${removing.eventId}`)
    if (failure) {
      setRemoveError(failure)
    } else {
      setRemoveError('')
      router.refresh()
    }
    setRemoving(null)
  }

  return (
    // As tall as the room there is, and taller when the calendar needs it: the page is the only thing that scrolls.
    <div className="cal-root flex w-full min-w-0 flex-[1_0_auto] flex-col gap-4 text-[var(--text)]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-heading)]">Calendar</h1>
        <div className="flex gap-2 max-sm:w-full max-sm:[&>*]:flex-1">
          <Link
            href="/calendar/leave"
            className="btn-secondary min-h-11 whitespace-nowrap"
            style={{ textDecoration: 'none' }}
          >
            Leave requests{waiting}
          </Link>
          {canEdit && (
            <button
              type="button"
              className="btn-primary min-h-11 whitespace-nowrap"
              onClick={() => setForm(blankForm(date))}
            >
              <Plus size={16} aria-hidden="true" /> New event
            </button>
          )}
        </div>
      </header>

      {removeError && (
        <p role="alert" className="rounded-xl border px-3 py-2 text-[13px]">
          {removeError}
        </p>
      )}

      {/* Escape closes the day from the grid or from its details. The drawer and the search deal with their own. */}
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions */}
      <div
        className="flex flex-1 items-stretch gap-4"
        onKeyDown={(event) => {
          if (event.key === 'Escape' && open && !narrow && !event.defaultPrevented) closeDay()
        }}
      >
        <section
          aria-label="Calendar"
          className={`cal-card flex min-w-0 flex-1 flex-col ${view === 'year' ? 'gap-3' : ''}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 pt-3 sm:px-4">
            {/* The buttons come first, so they stay put while the name beside them grows and shrinks. */}
            <div className="flex min-w-0 items-center gap-1">
              <button
                type="button"
                onClick={() => moveTo(today)}
                className="cal-control mr-1 cursor-pointer border border-[var(--cal-line)] px-3.5 font-semibold"
              >
                Today
              </button>
              <button
                type="button"
                className="cal-control cursor-pointer"
                aria-label={`Previous ${STEP_NAME[view]}`}
                onClick={() => go(-1)}
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="cal-control cursor-pointer"
                aria-label={`Next ${STEP_NAME[view]}`}
                onClick={() => go(1)}
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              <h2
                aria-live="polite"
                className="ml-1.5 whitespace-nowrap text-base font-bold text-[var(--text-heading)] sm:text-lg"
              >
                {shown}
              </h2>
              {daysLeft !== null && (
                <span className="ml-2 mt-0.5 hidden whitespace-nowrap text-xs text-[var(--mute)] sm:inline">
                  {plural(daysLeft, 'working day')} left
                </span>
              )}
            </div>
            <div className="flex w-full items-center justify-between gap-2 sm:ml-auto sm:w-auto">
              {/* Every entry, even a filtered-out kind: a search is for finding what is not in front of you. */}
              <CalendarSearch
                items={items}
                today={today}
                year={year}
                buttonClassName="cal-control cursor-pointer"
                onPick={(day) => openDay(day, true)}
              />
              <div
                role="group"
                aria-label="Calendar view"
                className="glide glide-solid flex items-center rounded-full border border-[var(--cal-line)] p-1"
              >
                <GlideHighlight />
                {VIEWS.map((choice) => (
                  <button
                    key={choice.id}
                    type="button"
                    aria-pressed={view === choice.id}
                    onClick={() => {
                      setView(choice.id)
                      setSlide(null)
                    }}
                    className="min-h-8 cursor-pointer rounded-full px-3 text-xs font-bold text-[var(--mute)] hover:text-[var(--text)] sm:px-4 pointer-coarse:min-h-11"
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {view !== 'year' && (
            <div role="group" aria-label="Show on calendar" className="flex flex-wrap items-center gap-x-1 px-2 py-1.5">
              {KIND_ORDER.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={layers[kind]}
                  onClick={() => toggleLayer(kind)}
                  className={`cal-control cursor-pointer gap-1.5 px-2 !text-xs ${
                    layers[kind] ? '' : '!text-[var(--mute)] line-through [&>span]:opacity-35'
                  }`}
                >
                  <KindShape kind={kind} />
                  {KINDS[kind].label}
                </button>
              ))}
            </div>
          )}

          {view === 'month' && (
            <MonthGrid
              date={date}
              today={today}
              items={rows}
              showSelection={open}
              statusOf={statusOf}
              onSelect={(day) => openDay(day)}
              onMove={(next) => moveTo(next, true)}
              slide={slide}
            />
          )}
          {view === 'week' && (
            <WeekView
              date={date}
              today={today}
              items={rows}
              showSelection={open}
              statusOf={statusOf}
              onSelect={(day) => openDay(day)}
              onMove={(next) => moveTo(next, true)}
              slide={slide}
            />
          )}
          {/* What the days are described by for a screen reader. */}
          {view !== 'agenda' && (
            <p id="calendar-keys" className="sr-only">
              Keyboard: arrow keys move by day or week, Home and End jump to the ends of the week, Page Up and Page Down
              change {view === 'week' ? 'week' : 'month'}, and Shift with those changes{' '}
              {view === 'week' ? 'month' : 'year'}. Enter opens the day.
            </p>
          )}
          {view === 'agenda' && (
            <AgendaList date={date} today={today} items={visible} onSelect={(day) => openDay(day)} />
          )}
          {view === 'year' && (
            <YearGrid
              year={Number(date.slice(0, 4))}
              today={today}
              selected={date}
              showSelection={open}
              rules={data.weeklyOff}
              events={data.events}
              items={items}
              onSelect={(day) => openDay(day)}
              onMove={(next) => moveTo(next, true)}
              onPickMonth={pickMonth}
            />
          )}
        </section>

        {open && (
          <DayInspector overlay={narrow} onClose={closeDay}>
            <DayPanel
              date={date}
              today={today}
              items={itemsOn(date, items)}
              status={status}
              canEdit={canEdit}
              canEditLeave={canManageLeave}
              updatesHref={updatesHref}
              onClose={closeDay}
              onAdd={() => setForm(blankForm(date))}
              onEdit={(item) => setForm(formFromItem(item as CalendarItem & { kind: CalendarKind }))}
              onDelete={(item) => setRemoving(item)}
            />
          </DayInspector>
        )}
      </div>

      {form && (
        <EventDialog
          initial={form}
          items={items}
          rules={data.weeklyOff}
          people={people}
          canAddLeave={canManageLeave}
          today={today}
          viewedYear={year}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null)
            router.refresh()
          }}
        />
      )}

      <ConfirmDialog
        isOpen={removing !== null}
        destructive
        title={removing ? `Remove “${removing.title}”?` : 'Remove entry?'}
        description="It disappears from the calendar for everyone. This cannot be undone."
        confirmText="Remove"
        onCancel={() => setRemoving(null)}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  )
}
