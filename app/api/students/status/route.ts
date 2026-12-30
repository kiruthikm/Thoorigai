import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { studentRegisterIdQuerySchema, studyStatusSchema } from '@/modules/students/schema'
import { changeStudyStatus } from '@/modules/students/service'

/** POST /api/students/status?registerId=1048 — put a student on hold, change the hold, drop them or resume them. */
export const POST = withApi(
  { roles: rolesFor('students', 'update'), query: studentRegisterIdQuerySchema, body: studyStatusSchema },
  async ({ query, body }) => apiResult(await changeStudyStatus(query.registerId, body)),
)
