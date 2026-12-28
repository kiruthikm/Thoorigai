import 'server-only'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { ConflictError, ForbiddenError, InternalError, NotFoundError, ValidationError } from '@/lib/http/errors'
import type { LeaveDecision, LeaveInput, LeaveRequest } from './types'

// The database decides everything that matters (supabase/migrations/20270103120000_leave_requests.sql): who reads which
// requests, that only an admin answers, and that approved leave goes on the calendar. These functions shape the
// results and turn its refusals into messages a person can act on.

const requestsSchema = z.array(
  z.object({
    id: z.string(),
    userId: z.string(),
    personName: z.string(),
    startDate: z.string(),
    endDate: z.string(),
    reason: z.string(),
    status: z.enum(['pending', 'approved', 'rejected', 'cancelled']),
    comment: z.string(),
    decidedBy: z.string().nullable(),
    createdAt: z.string(),
  }),
)

/** "LEAVE_DATES: leave starts between..." -> "Leave starts between..." */
function readable(message: string): string {
  const text = message.replace(/^LEAVE_[A-Z_]+:\s*/, '')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function leaveError(error: { code?: string; message?: string }): never {
  const message = readable(error.message ?? '')
  if (error.code === '42501') throw new ForbiddenError(message)
  if (error.code === '23505') throw new ConflictError(message)
  if (error.code === 'P0002') throw new NotFoundError(message)
  if (error.code === '22023') throw new ValidationError(message)
  throw new InternalError('Could not save the leave request. Please try again.')
}

/** Every request for an admin, their own for everyone else. What is waiting comes first. */
export async function getLeaveRequests(): Promise<LeaveRequest[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_leave_requests')
  const parsed = error ? null : requestsSchema.safeParse(data)
  if (!parsed?.success) throw new InternalError('Could not load the leave requests.')
  return parsed.data
}

export async function requestLeave(input: LeaveInput): Promise<{ id: string }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('request_leave', {
    p_start_date: input.startDate,
    p_end_date: input.endDate || undefined,
    p_reason: input.reason,
  })
  if (error) leaveError(error)
  const id = data && typeof data === 'object' && !Array.isArray(data) ? data.id : null
  if (typeof id !== 'string') throw new InternalError('Could not save the leave request. Please try again.')
  return { id }
}

export async function cancelLeaveRequest(id: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('cancel_leave_request', { p_id: id })
  if (error) leaveError(error)
}

export async function decideLeaveRequest(id: string, decision: LeaveDecision, comment: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc('decide_leave_request', { p_id: id, p_decision: decision, p_comment: comment })
  if (error) leaveError(error)
}
