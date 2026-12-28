import { z } from 'zod'
import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { cancelLeaveRequest, decideLeaveRequest, requestLeave } from '@/modules/leave/service'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.')
const askSchema = z.object({ startDate: isoDate, endDate: isoDate.nullish(), reason: z.string().max(1000).default('') })
const answerSchema = z.object({
  id: z.string().uuid(),
  decision: z.enum(['approved', 'rejected', 'comment']),
  comment: z.string().max(1000).default(''),
})

// Everyone on the team asks for their own leave and may withdraw it; only admins answer.
export const POST = withApi({ roles: rolesFor('leave', 'create'), body: askSchema }, async ({ body }) =>
  apiResult(await requestLeave(body), { status: 201 }),
)

export const PATCH = withApi({ roles: rolesFor('leave', 'manage'), body: answerSchema }, async ({ body }) => {
  await decideLeaveRequest(body.id, body.decision, body.comment)
  return apiResult({ id: body.id })
})

export const DELETE = withApi(
  { roles: rolesFor('leave', 'create'), query: z.object({ id: z.string().uuid() }) },
  async ({ query }) => {
    await cancelLeaveRequest(query.id)
    return apiResult({ id: query.id })
  },
)
