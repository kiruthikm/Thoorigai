import { z } from 'zod'
import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { disconnectGithub, setGithubSummaries } from '@/modules/github/service'

// Forgets the caller's GitHub account and the commits kept for them.
export const DELETE = withApi({ roles: rolesFor('updates', 'create') }, async ({ supabase }) => {
  await disconnectGithub(supabase!)
  return apiResult({ connected: false })
})

// Whether the caller's commit messages may be sent to the AI service that writes the summary.
export const PATCH = withApi(
  { roles: rolesFor('updates', 'create'), body: z.object({ summaries: z.boolean() }).strict() },
  async ({ body, supabase }) => {
    await setGithubSummaries(supabase!, body.summaries)
    return apiResult({ summaries: body.summaries })
  },
)
