import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { forgetCachedCredentials } from '@/lib/verification/invalidate'
import { cancelRefundSchema } from '@/modules/payments/schema'
import { cancelRefund } from '@/modules/payments/refunds'

/** POST /api/refunds/cancel — undo a refund recorded by mistake (admins only); its receipt stops verifying. */
export const POST = withApi(
  {
    roles: rolesFor('payments', 'update'),
    body: cancelRefundSchema,
    recentMfa: true,
    userRateLimit: { limit: 10, window: '1 m' },
  },
  async ({ body }) => {
    const result = await cancelRefund(body)
    forgetCachedCredentials()
    return apiResult(result)
  },
)
