import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/current-profile'
import { can } from '@/lib/auth/permissions'
import { addDaysIso, indiaToday, isIsoDate } from '@/lib/dates'
import { getCalendar, listLeavePeople } from '@/modules/calendar/service'
import { getLeaveRequests } from '@/modules/leave/service'
import { CalendarView, type CalendarViewMode } from '@/modules/calendar/components/CalendarView'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Calendar' }

// The calendar accepts dates from 2020 (the database's earliest) to 2100.
const MIN_DATE = '2020-01-01'
const MAX_DATE = '2100-12-31'

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const profile = await requirePermission('calendar', 'read')
  const params = await searchParams
  const today = indiaToday()
  const requested = typeof params.date === 'string' ? params.date : ''
  const date = isIsoDate(requested) && requested >= MIN_DATE && requested <= MAX_DATE ? requested : today
  const view: CalendarViewMode =
    params.view === 'week' || params.view === 'agenda' || params.view === 'year' ? params.view : 'month'
  const year = Number(date.slice(0, 4))

  // One whole year plus the days of the neighbouring weeks the first and last grids show: at most 380 of the 400
  // days get_calendar() allows. Moving between months and views then needs no further trip to the server.
  const canManageLeave = can(profile.role, 'leave', 'manage')
  const [data, people, leave] = await Promise.all([
    getCalendar(addDaysIso(`${year}-01-01`, -7), addDaysIso(`${year}-12-31`, 7)),
    listLeavePeople(),
    // Only for the count beside the link: the calendar opens without it.
    canManageLeave ? getLeaveRequests().catch(() => []) : [],
  ])

  return (
    <CalendarView
      key={year}
      data={data}
      year={year}
      today={today}
      initialDate={date}
      initialView={view}
      initialOpen={date === requested}
      viewChosen={typeof params.view === 'string'}
      canEdit={can(profile.role, 'calendar', 'create')}
      isManager={can(profile.role, 'updates', 'manage')}
      canManageLeave={canManageLeave}
      leaveWaiting={leave.filter((request) => request.status === 'pending').length}
      people={people}
    />
  )
}
