import { addDaysIso } from '@/lib/dates'
import { KINDS } from './kinds'
import { plural, rangeText } from './format'
import { isWeeklyOff } from './off-days'
import type { BatchMarker, CalendarData, CalendarEvent, CalendarItem, DailyLeave, WeeklyOffRule } from './types'

const firstName = (name: string) => name.trim().split(/\s+/)[0] || name

function eventDetail(event: CalendarEvent): string {
  const parts: string[] = [KINDS[event.kind].label]
  if (event.halfDay) parts.push('half day')
  if (event.kind === 'holiday' || event.kind === 'closed') {
    if (!event.halfDay) parts.push(event.closesClasses ? 'classes closed' : 'classes run')
  }
  return parts.join(' · ')
}

function fromEvent(event: CalendarEvent): CalendarItem {
  const leave = event.kind === 'leave'
  const person = event.personName ?? 'Team member'
  return {
    key: `event:${event.id}`,
    kind: event.kind,
    title: leave ? `${person} on leave` : event.title,
    start: event.startDate,
    end: event.endDate,
    halfDay: event.halfDay,
    closesClasses: event.closesClasses,
    note: event.note,
    detail: eventDetail(event),
    eventId: event.id,
    userId: event.userId,
  }
}

/**
 * Leave people marked in Daily updates, as bars: consecutive days by one person become one bar, and a weekly off
 * in between (a Sunday) does not break it. A day already covered by a leave entry on the calendar is not drawn twice.
 */
function fromDailyLeave(
  marks: readonly DailyLeave[],
  events: readonly CalendarEvent[],
  rules: readonly WeeklyOffRule[],
): CalendarItem[] {
  const covered = (mark: DailyLeave) =>
    events.some(
      (e) => e.kind === 'leave' && e.userId === mark.userId && e.startDate <= mark.date && mark.date <= e.endDate,
    )
  const sorted = marks
    .filter((mark) => !covered(mark))
    .sort((a, b) => a.userId.localeCompare(b.userId) || a.date.localeCompare(b.date))

  const items: CalendarItem[] = []
  let run: { userId: string; name: string; start: string; end: string } | null = null
  const flush = () => {
    if (!run) return
    items.push({
      key: `daily-leave:${run.userId}:${run.start}`,
      kind: 'leave',
      title: `${run.name} on leave`,
      start: run.start,
      end: run.end,
      halfDay: false,
      closesClasses: false,
      note: '',
      detail: 'Leave · marked in Daily updates',
      eventId: null,
      userId: run.userId,
    })
    run = null
  }
  const continues = (prevEnd: string, date: string) => {
    for (let day = addDaysIso(prevEnd, 1); day < date; day = addDaysIso(day, 1)) {
      if (!isWeeklyOff(day, rules)) return false
    }
    return date > prevEnd
  }
  for (const mark of sorted) {
    if (run && run.userId === mark.userId && continues(run.end, mark.date)) {
      run.end = mark.date
      continue
    }
    flush()
    run = { userId: mark.userId, name: mark.personName, start: mark.date, end: mark.date }
  }
  flush()
  return items
}

function fromBatch(batch: BatchMarker): CalendarItem {
  const starts = batch.kind === 'start'
  const size = plural(batch.students, 'student')
  return {
    key: `batch:${batch.kind}:${batch.date}:${batch.course}:${batch.batch ?? ''}`,
    kind: 'batch',
    title: `${batch.course} ${starts ? 'starts' : 'ends'}`,
    start: batch.date,
    end: batch.date,
    halfDay: false,
    closesClasses: false,
    note: '',
    detail: `Batch ${starts ? 'starts' : 'ends'} · ${size}${batch.batch ? ` · ${batch.batch}` : ''}`,
    eventId: null,
    userId: null,
  }
}

/** Everything the views draw, from what get_calendar returned. */
export function buildItems(data: CalendarData): CalendarItem[] {
  return [
    ...data.events.map(fromEvent),
    ...fromDailyLeave(data.leave, data.events, data.weeklyOff),
    ...data.batches.map(fromBatch),
  ]
}

/** The words on an entry. A half day says so, because the day is still worked. */
export function entryTitle(item: CalendarItem): string {
  return item.halfDay && (item.kind === 'holiday' || item.kind === 'closed') ? `Half day · ${item.title}` : item.title
}

/** The line under an entry's title: only what the title does not already say. */
export function entryMeta(item: CalendarItem): string {
  if (item.kind === 'batch') return item.detail.replace(/^Batch (starts|ends) · /, '')
  if (item.kind === 'leave') {
    const rest = item.detail.replace(/^Leave( · )?/, '')
    return rest.charAt(0).toUpperCase() + rest.slice(1)
  }
  return item.detail
}

/** Everything about an entry, for the tooltip of a row too narrow to say it. */
export function entryTooltip(item: CalendarItem): string {
  return [item.title, entryMeta(item), rangeText(item)].filter(Boolean).join(' · ')
}
