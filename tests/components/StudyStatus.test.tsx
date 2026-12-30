// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Student } from '@/lib/types'
import { addDaysIso, formatIndiaDate, indiaToday } from '@/lib/dates'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

import { Status } from '@/components/Status'
import { StudyStatusDialog } from '@/modules/students/components/student-detail/StudyStatusDialog'
import { AwayNotice } from '@/modules/students/components/student-detail/AwayNotice'
import { BatchStartCell } from '@/modules/students/components/StudentCells'

const today = indiaToday()
const student: Student = {
  registerId: 1048,
  name: 'Asha Devi',
  course: 'Full Stack',
  batch: 'Morning',
  batchStartDate: addDaysIso(today, -30),
  batchEndDate: addDaysIso(today, 30),
  total: 10000,
  paid: 4000,
  phone: '9000000000',
  status: 'Pending',
}
const held: Student = { ...student, studyStatus: 'on_hold', awaySince: addDaysIso(today, -7) }
const fetchMock = vi.fn()
const sent = () => JSON.parse(fetchMock.mock.calls[0][1].body)

describe('StudyStatusDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ data: {} }) })
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })
  const open = (props: Partial<React.ComponentProps<typeof StudyStatusDialog>> = {}) => {
    const onClose = vi.fn()
    render(<StudyStatusDialog student={student} mode="leave" canDrop balance={6000} onClose={onClose} {...props} />)
    return onClose
  }

  it('puts a student on hold from today, with no return date or reason needed', async () => {
    const onClose = open()
    expect(screen.getByText(/₹6,000 balance shows as on hold/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Put on hold' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(fetchMock.mock.calls[0][0]).toBe('/api/students/status?registerId=1048')
    expect(sent()).toEqual({ action: 'hold', startedOn: today, expectedReturnOn: null, reason: '' })
    expect(refresh).toHaveBeenCalled()
  })

  it('starts tomorrow for someone who came today', () => {
    open({ cameToday: true })
    expect(screen.getByLabelText('First day away')).toHaveValue(addDaysIso(today, 1))
  })

  it('lets only admins and moderators choose dropping out, and asks why', async () => {
    open({ canDrop: false })
    expect(screen.queryByRole('button', { name: 'Dropped out' })).toBeNull()
    cleanup()
    open()
    await userEvent.click(screen.getByRole('button', { name: 'Dropped out' }))
    await userEvent.click(screen.getByRole('button', { name: 'Mark as dropped out' }))
    expect(fetchMock).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('Reason'), 'Moved to Chennai')
    await userEvent.click(screen.getByRole('button', { name: 'Mark as dropped out' }))
    await waitFor(() => expect(fetchMock).toHaveBeenCalled())
    expect(sent()).toEqual({ action: 'drop', startedOn: today, reason: 'Moved to Chennai' })
  })

  it('shows the new end date before resuming, and keeps the dialog open when it fails', async () => {
    const onClose = open({ student: held, mode: 'resume' })
    // Seven days away with a class every day: the end date moves seven days.
    expect(screen.getByText(new RegExp(`to ${formatIndiaDate(addDaysIso(today, 37))}`))).toBeInTheDocument()
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: { message: 'Student not found.' } }) })
    await userEvent.click(screen.getByRole('button', { name: 'Resume' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Student not found.')
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('AwayNotice', () => {
  afterEach(cleanup)
  const show = (who: Student, canDrop: boolean) =>
    render(<AwayNotice student={who} reason="Exams" canDrop={canDrop} onAction={vi.fn()} />)

  it('says nothing while the student is attending', () => {
    expect(show(student, true).container).toBeEmptyDOMElement()
  })

  it('says when they were due back, and lets staff resume a hold but not drop', () => {
    show({ ...held, expectedReturnOn: addDaysIso(today, -1) }, false)
    expect(screen.getByRole('heading')).toHaveTextContent(`On hold since ${formatIndiaDate(held.awaySince!)}`)
    expect(screen.getByText(/Was due back/)).toBeInTheDocument()
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Change', 'Resume'])
  })

  it('lets only admins and moderators bring back a student who dropped out', () => {
    const dropped: Student = { ...held, studyStatus: 'dropped' }
    show(dropped, false)
    expect(screen.queryByRole('button')).toBeNull()
    cleanup()
    show(dropped, true)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Resume'])
  })
})

describe('BatchStartCell', () => {
  afterEach(cleanup)
  it('shows time away instead of course progress', () => {
    render(<BatchStartCell student={held} durationByCourse={new Map()} today={today} />)
    expect(screen.getByText(/^On hold since/)).toBeInTheDocument()
    expect(screen.queryByText(/Week/)).toBeNull()
  })
})

describe('Status', () => {
  afterEach(cleanup)

  it('does not call the fee of a dropped-out student pending', () => {
    const { rerender, container } = render(<Status status="Pending" studyStatus="dropped" />)
    expect(container).toBeEmptyDOMElement()
    rerender(<Status status="Fully Paid" studyStatus="dropped" />)
    expect(screen.getByText('Fully Paid')).toBeInTheDocument()
    rerender(<Status status="Pending" studyStatus="on_hold" />)
    expect(screen.getByText('Pending')).toBeInTheDocument()
  })
})
