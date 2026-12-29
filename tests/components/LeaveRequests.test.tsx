// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

const nav = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => nav }))

import { LeaveRequests } from '@/modules/leave/components/LeaveRequests'
import type { LeaveRequest } from '@/modules/leave/types'

const request = (over: Partial<LeaveRequest> & { id: string }): LeaveRequest => ({
  userId: 'u1',
  personName: 'Priya Raman',
  startDate: '2027-01-12',
  endDate: '2027-01-14',
  reason: 'wedding',
  status: 'pending',
  comment: '',
  decidedBy: null,
  createdAt: '2027-01-01T10:00:00Z',
  ...over,
})

const fetchMock = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockResolvedValue({ ok: true, json: async () => ({}) })
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const show = (requests: LeaveRequest[], over = {}) =>
  render(<LeaveRequests requests={requests} userId="u1" canAnswer={false} today="2027-01-05" {...over} />)
const sent = () => {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  return { url, method: init.method, body: init.body ? JSON.parse(init.body) : null }
}

describe('someone asking for leave', () => {
  it('sends the days and the reason, then closes the form', async () => {
    const user = userEvent.setup()
    show([])
    expect(screen.getByRole('heading', { name: 'No leave requests yet' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Request leave' }))
    await user.type(screen.getByLabelText(/^Reason/), 'fever')
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(sent()).toEqual({
      url: '/api/leave',
      method: 'POST',
      body: { startDate: '2027-01-05', endDate: null, reason: 'fever' },
    })
    expect(nav.refresh).toHaveBeenCalled()
    expect(screen.queryByRole('form')).not.toBeInTheDocument()
  })

  it('keeps the form and says why when it is refused', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: { message: 'You already have leave.' } }) })
    show([])
    await user.click(screen.getByRole('button', { name: 'Request leave' }))
    await user.click(screen.getByRole('button', { name: 'Send request' }))
    expect(screen.getByRole('alert')).toHaveTextContent('You already have leave.')
    expect(nav.refresh).not.toHaveBeenCalled()
  })

  it('sees the answer and the comment, may withdraw what is waiting, and never gets the buttons to answer', async () => {
    const user = userEvent.setup()
    show([request({ id: 'a' }), request({ id: 'b', status: 'rejected', comment: 'Exam week', decidedBy: 'Asha' })])
    expect(screen.queryByRole('button', { name: /^(Approve|Reject)/ })).not.toBeInTheDocument()
    expect(screen.getByText('Rejected by Asha')).toBeInTheDocument()
    expect(screen.getByText('Exam week')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Withdraw' }))
    expect(sent()).toMatchObject({ url: '/api/leave?id=a', method: 'DELETE' })
  })
})

describe('an admin answering', () => {
  it.each([
    [/^Approve Priya Raman/, 'approved'],
    [/^Reject Priya Raman/, 'rejected'],
    ['Comment only', 'comment'],
  ])('%s sends the decision with the comment', async (name, decision) => {
    const user = userEvent.setup()
    show([request({ id: 'a' })], { userId: 'admin', canAnswer: true })
    const waiting = within(screen.getByRole('region', { name: 'Waiting' }))
    expect(waiting.queryByRole('button', { name: 'Comment only' })).not.toBeInTheDocument()
    expect(waiting.queryByRole('button', { name: 'Withdraw' })).not.toBeInTheDocument()
    await user.type(waiting.getByLabelText(/^Comment for Priya Raman, 12 Jan – 14 Jan 2027/), 'Who covers?')
    await user.click(waiting.getByRole('button', { name }))
    expect(sent()).toEqual({
      url: '/api/leave',
      method: 'PATCH',
      body: { id: 'a', decision, comment: 'Who covers?' },
    })
    expect(nav.refresh).toHaveBeenCalled()
  })
})
