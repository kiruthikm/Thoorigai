import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { summariseMyDays } from '@/modules/github/service'

// Waits for the AI service, which has 20 seconds.
export const maxDuration = 30

// Writes the summaries the caller's own days still need. Daily updates asks for this by itself, so it is limited: a
// refusal costs nothing but the nicer wording.
export const POST = withApi(
  { roles: rolesFor('updates', 'create'), userRateLimit: { limit: 10, window: '15 m' } },
  async ({ request, requestId, supabase }) => {
    // Vercel puts this on every request to a function; the AI Gateway takes it in place of a key.
    const token = request.headers.get('x-vercel-oidc-token')
    return apiResult({ days: await summariseMyDays(supabase!, token, requestId) })
  },
)
