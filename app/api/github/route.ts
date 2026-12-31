import { apiResult, withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { disconnectGithub } from '@/modules/github/service'

// Forgets the caller's GitHub account and the commits kept for them.
export const DELETE = withApi({ roles: rolesFor('updates', 'create') }, async ({ supabase }) => {
  await disconnectGithub(supabase!)
  return apiResult({ connected: false })
})
