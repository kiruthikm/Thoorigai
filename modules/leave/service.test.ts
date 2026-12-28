import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))

import { cancelLeaveRequest, decideLeaveRequest, getLeaveRequests, requestLeave } from './service'

beforeEach(() => vi.clearAllMocks())

const row = {
  id: 'r1',
  userId: 'u1',
  personName: 'Priya Raman',
  startDate: '2027-01-12',
  endDate: '2027-01-14',
  reason: 'wedding',
  status: 'pending',
  comment: '',
  decidedBy: null,
  createdAt: '2027-01-01T10:00:00Z',
}

describe('reading leave requests', () => {
  it('returns the checked rows, and a plain message when they cannot be read', async () => {
    mocks.rpc.mockResolvedValue({ data: [row], error: null })
    expect(await getLeaveRequests()).toEqual([row])
    mocks.rpc.mockResolvedValue({ data: [{ ...row, status: 'maybe' }], error: null })
    await expect(getLeaveRequests()).rejects.toThrow('Could not load the leave requests.')
    mocks.rpc.mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } })
    await expect(getLeaveRequests()).rejects.toThrow('Could not load the leave requests.')
  })
})

describe('asking, withdrawing and answering', () => {
  it('sends what the database functions take', async () => {
    mocks.rpc.mockResolvedValue({ data: { id: 'r2' }, error: null })
    expect(await requestLeave({ startDate: '2027-01-12', endDate: '', reason: 'x' })).toEqual({ id: 'r2' })
    expect(mocks.rpc).toHaveBeenLastCalledWith('request_leave', {
      p_start_date: '2027-01-12',
      p_end_date: undefined,
      p_reason: 'x',
    })
    await cancelLeaveRequest('r2')
    expect(mocks.rpc).toHaveBeenLastCalledWith('cancel_leave_request', { p_id: 'r2' })
    await decideLeaveRequest('r2', 'rejected', 'Exam week')
    expect(mocks.rpc).toHaveBeenLastCalledWith('decide_leave_request', {
      p_id: 'r2',
      p_decision: 'rejected',
      p_comment: 'Exam week',
    })
  })

  it.each([
    ['42501', 'Only admins answer leave requests.', 403, 'Only admins answer leave requests.'],
    ['23505', 'LEAVE_DECIDED: that request has already been answered.', 409, 'That request has already been answered.'],
    ['P0002', 'LEAVE_NOT_FOUND: that request was not found.', 404, 'That request was not found.'],
    ['22023', 'LEAVE_COMMENT: write a comment first.', 400, 'Write a comment first.'],
    ['XX000', 'internal detail', 500, 'Could not save the leave request. Please try again.'],
  ])('turns %s into a message a person can act on', async (code, message, status, shown) => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code, message } })
    await expect(decideLeaveRequest('r1', 'approved', '')).rejects.toMatchObject({ status, message: shown })
  })
})
