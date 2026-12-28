export type LeaveStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

/** One request, as get_leave_requests returns it. */
export type LeaveRequest = {
  id: string
  userId: string
  personName: string
  startDate: string
  endDate: string
  reason: string
  status: LeaveStatus
  /** What an admin wrote back. */
  comment: string
  /** Who approved or rejected it. */
  decidedBy: string | null
  createdAt: string
}

export type LeaveInput = { startDate: string; endDate?: string | null; reason: string }

/** `comment` writes back without answering. */
export type LeaveDecision = 'approved' | 'rejected' | 'comment'
