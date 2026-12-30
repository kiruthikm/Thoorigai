// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

const nav = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))

import { CalendarView } from '@/modules/calendar/components/CalendarView'
import type { CalendarData, CalendarEvent } from '@/modules/calendar/types'

const event = (over: Partial<CalendarEvent> & { id: string }): CalendarEvent => ({
  kind: 'holiday',
  title: over.id,
  startDate: '2027-01-26',
  endDate: '2027-01-26',
  halfDay: false,
  closesClasses: true,
  userId: null,
  personName: null,
  note: '',
  ...over,
})

const data: CalendarData = {
  weeklyOff: [{ weekday: 7, weeks: null }],
  events: [
    event({ id: 'rd', title: 'Republic Day' }),
    event({
      id: 'half',
      kind: 'closed',
      title: 'Closes at 1 pm',
      halfDay: true,
      closesClasses: false,
      startDate: '2027-01-27',
      endDate: '2027-01-27',
    }),
    event({
      id: 'l1',
      kind: 'leave',
      title: 'On leave',
      userId: 'u1',
      personName: 'Priya Raman',
      startDate: '2027-01-12',
      endDate: '2027-01-14',
      note: 'wedding',
    }),
  ],
  leave: [{ userId: 'u2', personName: 'Karthik S', date: '2027-01-20' }],
  batches: [{ kind: 'start', date: '2027-01-04', course: 'Python', batch: null, students: 8 }],
}

const people = [{ userId: 'u1', name: 'Priya Raman' }]

function setup(over: Partial<React.ComponentProps<typeof CalendarView>> = {}) {
  return render(
    <CalendarView
      data={data}
      year={2027}
      today="2027-01-10"
      initialDate="2027-01-13"
      initialView="month"
      initialOpen
      canEdit
      isManager
      canManageLeave
      people={people}
      {...over}
    />,
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  // A desktop screen: jsdom's own is 1024 px wide, where the day's details open over the calendar.
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const day = (iso: string) => document.querySelector<HTMLElement>(`[data-date="${iso}"]`)!

describe('the month grid', () => {
  it('has one tab stop, on the selected day, and names each day with what is on it', () => {
    setup()
    const stops = [...document.querySelectorAll('[data-date]')].filter((el) => el.getAttribute('tabindex') === '0')
    expect(stops).toHaveLength(1)
    expect(stops[0]).toBe(day('2027-01-13'))
    expect(day('2027-01-26')).toHaveAccessibleName(/Tuesday, 26 January.*Republic Day/)
    expect(day('2027-01-10')).toHaveAccessibleName(/Sunday, 10 January, today, weekly off/)
    expect(day('2027-01-10')).toHaveAttribute('aria-current', 'date')
    expect(day('2027-01-13')).toHaveAccessibleName(/Priya Raman on leave/)
  })

  it('names the month in a polite live heading so a change is announced', () => {
    setup()
    const heading = screen.getByRole('heading', { level: 2, name: 'January 2027' })
    expect(heading).toHaveAttribute('aria-live', 'polite')
    expect(screen.getAllByRole('columnheader').map((h) => h.getAttribute('aria-label'))).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday',
      'Sunday',
    ])
  })

  it('moves by a day or a week with the arrow keys and by the week with Home and End', async () => {
    const user = userEvent.setup()
    setup()
    day('2027-01-13').focus()
    await user.keyboard('{ArrowRight}')
    expect(day('2027-01-14')).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(day('2027-01-21')).toHaveFocus()
    await user.keyboard('{ArrowLeft}{ArrowUp}')
    expect(day('2027-01-13')).toHaveFocus()
    await user.keyboard('{Home}')
    expect(day('2027-01-11')).toHaveFocus()
    await user.keyboard('{End}')
    expect(day('2027-01-17')).toHaveFocus()
  })

  it('changes month with Page Up and Page Down, and the heading follows', async () => {
    const user = userEvent.setup()
    setup()
    day('2027-01-13').focus()
    await user.keyboard('{PageDown}')
    expect(screen.getByRole('heading', { level: 2, name: 'February 2027' })).toBeInTheDocument()
    expect(day('2027-02-13')).toHaveFocus()
    await user.keyboard('{PageUp}')
    expect(screen.getByRole('heading', { level: 2, name: 'January 2027' })).toBeInTheDocument()
    expect(nav.push).not.toHaveBeenCalled()
    // Back past New Year is another year of data: the server is asked for it instead of showing an empty month.
    await user.keyboard('{PageUp}')
    expect(nav.push).toHaveBeenCalledWith('/calendar?date=2026-12-13&view=month', { scroll: false })
  })

  it('loads the next year from the server when the keyboard crosses New Year', async () => {
    const user = userEvent.setup()
    setup({ initialDate: '2027-12-31' })
    day('2027-12-31').focus()
    await user.keyboard('{ArrowRight}')
    expect(nav.push).toHaveBeenCalledWith('/calendar?date=2028-01-01&view=month', { scroll: false })
  })

  it('shows the details of a tapped day in the panel', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(day('2027-01-26'))
    const panel = screen.getByRole('region', { name: /Tuesday, 26 January/ })
    expect(within(panel).getByText('Republic Day')).toBeInTheDocument()
    expect(within(panel).getByText('Public holiday · classes closed')).toBeInTheDocument()
  })

  it('treats a half day as a working day', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(day('2027-01-27'))
    const panel = screen.getByRole('region', { name: /Wednesday, 27 January/ })
    expect(within(panel).getByText('Half day · Closes at 1 pm')).toBeInTheDocument()
    expect(within(panel).getByText('Half day')).toBeInTheDocument()
  })
})

describe('what each person sees', () => {
  it('lets admins and moderators add, edit and delete', async () => {
    const user = userEvent.setup()
    setup()
    expect(screen.getByRole('button', { name: 'New event' })).toBeInTheDocument()
    await user.click(day('2027-01-26'))
    expect(screen.getByRole('button', { name: 'Edit Republic Day' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Delete Republic Day' })).toBeInTheDocument()
  })

  it('leaves leave to admins: a moderator can neither add nor change it, and an admin sees how many wait', async () => {
    const user = userEvent.setup()
    const { unmount } = setup({ canManageLeave: false })
    expect(screen.queryByRole('button', { name: 'Edit Priya Raman on leave' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leave requests' })).toHaveAttribute('href', '/calendar/leave')
    await user.click(screen.getByRole('button', { name: 'New event' }))
    const kinds = within(screen.getByRole('group', { name: 'What is it?' }))
    expect(kinds.getByRole('button', { name: 'Event' })).toBeInTheDocument()
    expect(kinds.queryByRole('button', { name: 'Leave' })).not.toBeInTheDocument()
    unmount()
    setup({ leaveWaiting: 2 })
    expect(screen.getByRole('button', { name: 'Edit Priya Raman on leave' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Leave requests (2)' })).toBeInTheDocument()
  })

  it('gives staff the calendar to read with nothing to change', async () => {
    const user = userEvent.setup()
    setup({ canEdit: false, isManager: false })
    expect(screen.queryByRole('button', { name: 'New event' })).not.toBeInTheDocument()
    await user.click(day('2027-01-26'))
    expect(screen.queryByRole('button', { name: 'Add event' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Delete / })).not.toBeInTheDocument()
  })

  it('shows leave to everyone, with the note only when the database sent it', async () => {
    const user = userEvent.setup()
    const { unmount } = setup()
    await user.click(day('2027-01-13'))
    expect(screen.getAllByText('wedding').length).toBeGreaterThan(0)
    unmount()

    // What get_calendar sends staff for someone else's leave: the note is empty.
    const redacted: CalendarData = {
      ...data,
      events: data.events.map((e) => (e.kind === 'leave' ? { ...e, note: '' } : e)),
    }
    setup({ data: redacted, canEdit: false, isManager: false })
    await user.click(day('2027-01-13'))
    expect(screen.getAllByText('Priya Raman on leave').length).toBeGreaterThan(0)
    expect(screen.queryByText('wedding')).not.toBeInTheDocument()
  })

  it('links managers to the day in Daily updates, and staff only to today', async () => {
    const user = userEvent.setup()
    const { unmount } = setup({ initialDate: '2027-01-08' })
    expect(screen.getByRole('link', { name: 'Open daily updates' })).toHaveAttribute(
      'href',
      '/daily-updates?view=team&date=2027-01-08',
    )
    unmount()

    setup({ isManager: false, canEdit: false, initialDate: '2027-01-08' })
    expect(screen.queryByRole('link', { name: 'Open daily updates' })).not.toBeInTheDocument()
    await user.click(day('2027-01-09'))
    expect(screen.queryByRole('link', { name: 'Open daily updates' })).not.toBeInTheDocument()
  })
})

describe('views and layers', () => {
  it('switches to the agenda and the year, which list the same entries', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Agenda' }))
    // The agenda is the one ordered list on the page; it lists the days that have something on them.
    const agenda = document.querySelector('ol')!
    expect(within(agenda).getByText('Republic Day')).toBeInTheDocument()
    expect(within(agenda).getByText('Priya Raman on leave')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Year' }))
    expect(screen.getByRole('heading', { level: 2, name: '2027' })).toBeInTheDocument()
    const january = within(screen.getByRole('region', { name: 'January' }))
    expect(january.getByRole('button', { name: /26 January.*public holiday, Republic Day/ })).toBeInTheDocument()
  })

  it('opens a day from the year, stays in the year, and moves between days with the keyboard', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Year' }))
    await user.click(screen.getByRole('button', { name: /26 January.*public holiday/ }))
    expect(screen.getByRole('heading', { level: 2, name: '2027' })).toBeInTheDocument()
    expect(within(screen.getByRole('complementary', { name: 'Selected day' })).getByText('Republic Day')).toBeVisible()
    expect(document.querySelectorAll('[data-date][tabindex="0"]')).toHaveLength(1)
    await user.keyboard('{ArrowRight}')
    expect(document.activeElement).toHaveAttribute('data-date', '2027-01-27')
    await user.keyboard('{PageDown}')
    expect(document.activeElement).toHaveAttribute('data-date', '2027-02-27')
  })

  it('hides a kind when its filter is turned off', async () => {
    const user = userEvent.setup()
    setup()
    const leaveButton = screen.getByRole('button', { name: 'Leave' })
    expect(leaveButton).toHaveAttribute('aria-pressed', 'true')
    expect(day('2027-01-13')).toHaveAccessibleName(/on leave/)
    await user.click(leaveButton)
    expect(leaveButton).toHaveAttribute('aria-pressed', 'false')
    // The cell's own description follows what the grid draws.
    expect(day('2027-01-13')).not.toHaveAccessibleName(/on leave/)
  })
})

describe('the header and toolbar', () => {
  it('says how many working days are left beside the current month only', async () => {
    const user = userEvent.setup()
    setup()
    // 10-31 January 2027: four Sundays and Republic Day are not worked.
    expect(screen.getByText('17 working days left')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(screen.queryByText(/working days? left/)).not.toBeInTheDocument()
  })
})

describe('the day inspector', () => {
  it('is closed until a day is chosen, and closing it puts the focus back on that day', async () => {
    const user = userEvent.setup()
    setup({ initialOpen: false })
    expect(screen.queryByRole('complementary', { name: 'Selected day' })).not.toBeInTheDocument()
    expect(day('2027-01-13')).not.toHaveAttribute('data-selected')
    await user.click(day('2027-01-26'))
    expect(screen.getByRole('complementary', { name: 'Selected day' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close day details' }))
    expect(screen.queryByRole('complementary', { name: 'Selected day' })).not.toBeInTheDocument()
    expect(day('2027-01-26')).toHaveFocus()
  })

  it('opens from the keyboard with Enter and closes with Escape', async () => {
    const user = userEvent.setup()
    setup({ initialOpen: false })
    day('2027-01-13').focus()
    await user.keyboard('{ArrowRight}')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
    await user.keyboard('{Enter}')
    expect(day('2027-01-14')).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument()
  })

  it('says so on an empty day', () => {
    setup({ initialDate: '2027-01-08' })
    expect(screen.getByText('No events scheduled.')).toBeInTheDocument()
  })

  it('draws three entries on a day and counts the rest', () => {
    const many = [1, 2, 3, 4, 5].map((n) =>
      event({ id: `e${n}`, kind: 'event', title: `Talk ${n}`, startDate: '2027-01-08', endDate: '2027-01-08' }),
    )
    setup({ data: { ...data, events: many } })
    expect(day('2027-01-08').querySelectorAll('[title]')).toHaveLength(3)
    expect(day('2027-01-08')).toHaveTextContent('+2 more')
  })
})

describe('today and the selected day', () => {
  it('marks today on its number and the selected day on its cell, and the two are different days here', () => {
    setup()
    const todayCell = document.querySelector('[data-date="2027-01-10"]') as HTMLElement
    const selectedCell = document.querySelector('[data-date="2027-01-13"]') as HTMLElement
    expect(todayCell).toHaveAttribute('aria-current', 'date')
    expect(selectedCell).not.toHaveAttribute('aria-current')
    expect(todayCell.querySelector('.bg-\\[var\\(--g1\\)\\]')).not.toBeNull()
    expect(selectedCell).toHaveAttribute('data-selected')
    expect(todayCell).not.toHaveAttribute('data-selected')
  })

  it('says Today in the inspector when the selected day is today', async () => {
    const user = userEvent.setup()
    setup()
    const panel = screen.getByRole('complementary', { name: 'Selected day' })
    expect(within(panel).getByText('Working day')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(within(panel).getByText('Today · Weekly off')).toBeInTheDocument()
  })
})

describe('the words on a bar', () => {
  it('shows the title and keeps the rest in the tooltip', () => {
    setup()
    const cell = document.querySelector('[data-date="2027-01-26"]') as HTMLElement
    const bar = cell.querySelector('[title]') as HTMLElement
    expect(bar).toHaveTextContent('Republic Day')
    expect(bar).toHaveAttribute('title', 'Republic Day · Public holiday · classes closed')
    const leave = (document.querySelector('[data-date="2027-01-12"]') as HTMLElement).querySelector('[title]')
    expect(leave).toHaveTextContent('Priya Raman on leave')
    expect(leave).toHaveAttribute('title', expect.stringContaining('Priya Raman on leave'))
  })
})

describe('batches of one course on the same day', () => {
  it('are one row in the month and separate rows in the details', () => {
    setup({
      initialDate: '2027-01-29',
      data: {
        ...data,
        batches: [
          { kind: 'end', date: '2027-01-29', course: 'Elite Course', batch: 'B1', students: 4 },
          { kind: 'end', date: '2027-01-29', course: 'Elite Course', batch: 'B2', students: 3 },
        ],
      },
    })
    expect(day('2027-01-29').querySelectorAll('[title]')).toHaveLength(1)
    expect(day('2027-01-29')).toHaveTextContent('Elite Courseends×2')
    expect(day('2027-01-29').querySelector('[title]')).toHaveAttribute('title', expect.stringContaining('2 batches'))
    const panel = screen.getByRole('complementary', { name: 'Selected day' })
    expect(within(panel).getByText('4 students · B1')).toBeInTheDocument()
    expect(within(panel).getByText('3 students · B2')).toBeInTheDocument()
  })
})

describe('the agenda', () => {
  it('lists what is ahead from today, into later months, and a row opens its day', async () => {
    const user = userEvent.setup()
    setup({
      initialOpen: false,
      initialView: 'agenda',
      data: {
        ...data,
        batches: [
          { kind: 'start', date: '2027-01-04', course: 'Python', batch: null, students: 8 },
          { kind: 'end', date: '2027-03-30', course: 'Elite Course', batch: 'B1', students: 4 },
        ],
      },
    })
    const agenda = document.querySelector('ol')!
    expect(within(agenda).queryByText('Python starts')).not.toBeInTheDocument() // the 4th has gone by
    expect(within(agenda).getByText('March 2027')).toBeInTheDocument()
    await user.click(within(agenda).getByRole('button', { name: /Elite Course ends/ }))
    const panel = screen.getByRole('complementary', { name: 'Selected day' })
    expect(within(panel).getByRole('heading', { name: 'Tuesday, 30 March' })).toBeInTheDocument()
  })
})

describe('the week view', () => {
  const openWeek = async (user: ReturnType<typeof userEvent.setup>) => {
    setup()
    await user.click(screen.getByRole('button', { name: 'Week' }))
  }

  it('shows the seven days of the selected day’s week with what is on each, and a heading that names the week', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    expect(screen.getByRole('heading', { level: 2, name: '11–17 Jan 2027' })).toBeInTheDocument()
    const week = screen.getByRole('group', { name: 'Week of 11–17 Jan 2027' })
    const tiles = within(week).getAllByRole('button')
    expect(tiles.map((tile) => tile.getAttribute('data-date'))).toEqual([
      '2027-01-11',
      '2027-01-12',
      '2027-01-13',
      '2027-01-14',
      '2027-01-15',
      '2027-01-16',
      '2027-01-17',
    ])
    // Three days of leave, one row on each day.
    expect(within(week).getAllByText('Priya Raman on leave')).toHaveLength(3)
    expect(tiles[2]).toHaveAccessibleName(/Wed 13 January, 1 entry/)
    expect(tiles[0]).toHaveAccessibleName(/Mon 11 January, nothing scheduled/)
    expect(tiles[6]).toHaveAccessibleName(/weekly off/)
  })

  it('has one tab stop on the selected day, and marks the selected day and today differently', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    const tiles = () => within(screen.getByRole('group', { name: /^Week of/ })).getAllByRole('button')
    expect(
      tiles()
        .filter((tile) => tile.getAttribute('tabindex') === '0')
        .map((tile) => tile.dataset.date),
    ).toEqual(['2027-01-13'])
    expect(tiles()[2]).toHaveAttribute('aria-pressed', 'true')
    // Today (Sunday the 10th) is not in this week, so nothing here is marked as today.
    expect(tiles().some((tile) => tile.hasAttribute('aria-current'))).toBe(false)
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    // In the week before, today is marked on its own tile and the selected day is still the 13th's neighbour (the 6th).
    const today = tiles().find((tile) => tile.dataset.date === '2027-01-10')!
    expect(today).toHaveAttribute('aria-current', 'date')
    expect(today).toHaveAttribute('aria-pressed', 'false')
    expect(tiles().filter((tile) => tile.getAttribute('aria-pressed') === 'true')).toHaveLength(1)
  })

  it('names the arrows for what they move by: a week in the week view, a month in the month view', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    expect(screen.getByRole('button', { name: 'Previous week' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Next week' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next month' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(screen.getByRole('button', { name: 'Next month' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Next week' })).not.toBeInTheDocument()
  })

  it('moves a week at a time with the arrows in the toolbar, and back to today', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    expect(screen.getByRole('heading', { level: 2, name: '18–24 Jan 2027' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    await user.click(screen.getByRole('button', { name: 'Previous week' }))
    expect(screen.getByRole('heading', { level: 2, name: '4–10 Jan 2027' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(screen.getByRole('heading', { level: 2, name: '4–10 Jan 2027' })).toBeInTheDocument()
  })

  it('moves by a day with the arrows and by a week with Page Down, keeping the focus on the day', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    document.querySelector<HTMLElement>('[data-date="2027-01-13"]')!.focus()
    await user.keyboard('{ArrowRight}')
    expect(document.querySelector('[data-date="2027-01-14"]')).toHaveFocus()
    await user.keyboard('{PageDown}')
    expect(document.querySelector('[data-date="2027-01-21"]')).toHaveFocus()
    expect(screen.getByRole('heading', { level: 2, name: '18–24 Jan 2027' })).toBeInTheDocument()
  })

  it('selects a day when its header is pressed, and the side panel follows', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    await user.click(document.querySelector('[data-date="2027-01-15"]')!)
    const panel = screen.getByRole('complementary', { name: 'Selected day' })
    expect(within(panel).getByRole('heading', { level: 2, name: 'Friday, 15 January' })).toBeInTheDocument()
  })

  it('is described to a screen reader by its own keys', async () => {
    const user = userEvent.setup()
    await openWeek(user)
    expect(screen.getByRole('group', { name: /^Week of/ })).toHaveAttribute('aria-describedby', 'calendar-keys')
    expect(document.getElementById('calendar-keys')).toHaveTextContent('Page Down change week')
  })

  it('is what the address asks for when it says view=week', () => {
    setup({ initialView: 'week' })
    expect(screen.getByRole('group', { name: 'Week of 11–17 Jan 2027' })).toBeInTheDocument()
    expect(screen.queryByRole('grid')).not.toBeInTheDocument()
  })
})

describe('sliding between months and weeks', () => {
  it('plays no slide when the page opens, and slides in from the right going forward and the left going back', async () => {
    const user = userEvent.setup()
    setup()
    const grid = () => screen.getByRole('grid')
    expect(grid().className).not.toMatch(/cal-slide/)
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(grid()).toHaveClass('cal-slide-next')
    await user.click(screen.getByRole('button', { name: 'Previous month' }))
    expect(grid()).toHaveClass('cal-slide-prev')
    expect(grid()).not.toHaveClass('cal-slide-next')
  })

  it('does not slide when only the selected day changes inside the month', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(document.querySelector('[data-date="2027-01-20"]')!)
    expect(screen.getByRole('grid').className).not.toMatch(/cal-slide/)
  })

  it('slides the week too, and takes the class off when the animation ends', async () => {
    const user = userEvent.setup()
    setup({ initialView: 'week' })
    await user.click(screen.getByRole('button', { name: 'Next week' }))
    const week = screen.getByRole('group', { name: /^Week of/ })
    expect(week).toHaveClass('cal-slide-next')
    week.dispatchEvent(new Event('animationend'))
    expect(week.className).not.toMatch(/cal-slide/)
  })
})

describe('searching the calendar', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    setup()
    await user.click(screen.getByRole('button', { name: 'Search the calendar' }))
    return screen.getByRole('combobox', { name: 'Search the calendar' })
  }

  it('opens from the toolbar with the box focused, says what it searches, and shows nothing until you type', async () => {
    const user = userEvent.setup()
    const box = await open(user)
    expect(box).toHaveFocus()
    expect(screen.getByRole('button', { name: 'Search the calendar' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText(/Searches 2027/)).toBeInTheDocument()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('opens with the slash key from anywhere on the page, but not while typing in a field', async () => {
    const user = userEvent.setup()
    setup()
    await user.keyboard('/')
    expect(screen.getByRole('combobox', { name: 'Search the calendar' })).toHaveFocus()
    await user.keyboard('re')
    expect(screen.getByRole('combobox')).toHaveValue('re') // a slash typed in the box would stay in the box
    await user.type(screen.getByRole('combobox'), '/')
    expect(screen.getByRole('combobox')).toHaveValue('re/')
  })

  it('lists the matches with their kind and day, and goes to the one you press Enter on', async () => {
    const user = userEvent.setup()
    const box = await open(user)
    await user.type(box, 'republic')
    const list = screen.getByRole('listbox', { name: 'Matches' })
    const options = within(list).getAllByRole('option')
    expect(options).toHaveLength(1)
    expect(options[0]).toHaveTextContent('Republic Day')
    expect(options[0]).toHaveTextContent('Public holiday · 26 Jan')
    expect(screen.getByText('1 match')).toBeInTheDocument()
    await user.keyboard('{Enter}')
    const panel = screen.getByRole('complementary', { name: 'Selected day' })
    expect(within(panel).getByRole('heading', { level: 2, name: 'Tuesday, 26 January' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(document.querySelector('[data-date="2027-01-26"]')).toHaveFocus()
  })

  it('moves through the matches with the arrows while the focus stays in the box, and a click picks one', async () => {
    const user = userEvent.setup()
    const box = await open(user)
    await user.type(box, 'leave')
    const options = screen.getAllByRole('option')
    expect(options.length).toBeGreaterThan(1)
    expect(options[0]).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
    expect(box).toHaveAttribute('aria-activedescendant', options[1].id)
    expect(box).toHaveFocus()
    await user.keyboard('{ArrowUp}{ArrowUp}')
    expect(options[options.length - 1]).toHaveAttribute('aria-selected', 'true')
    await user.click(options[0])
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('says so when nothing matches, and finds an entry whose layer is turned off', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Public holiday' })) // turn the holiday layer off
    await user.click(screen.getByRole('button', { name: 'Search the calendar' }))
    const box = screen.getByRole('combobox')
    await user.type(box, 'zzz')
    expect(screen.getByText(/Nothing in 2027 matches “zzz”/)).toBeInTheDocument()
    await user.clear(box)
    await user.type(box, 'republic')
    expect(screen.getAllByRole('option')).toHaveLength(1)
  })

  it('closes on Escape with the focus back on the button, and on a click elsewhere', async () => {
    const user = userEvent.setup()
    await open(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Search the calendar' })).toHaveFocus()
    await user.click(screen.getByRole('button', { name: 'Search the calendar' }))
    await user.click(document.body)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })
})
