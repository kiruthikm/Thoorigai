import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { forgetCachedCredentials } from '@/lib/verification/invalidate'
import { refundSchema } from '@/modules/payments/schema'
import { createRefund } from '@/modules/payments/refunds'

/** POST /api/refunds — record money given back to a student who dropped out (admins and moderators). */
export const POST = withApi(
  {
    roles: rolesFor('payments', 'create'),
    body: refundSchema,
    successStatus: 201,
    recentMfa: true,
    userRateLimit: { limit: 10, window: '1 m' },
  },
  async ({ body, request }) => {
    const result = await createRefund(body, request.headers.get('Idempotency-Key'))
    // The refunded invoice's public page now says so.
    forgetCachedCredentials()
    return apiResult(result, { status: 201 })
  },
)
