import 'server-only'
import { ConflictError, ForbiddenError, InternalError } from '@/lib/http/errors'
import { getSupabaseAdminClient } from '@/lib/supabase/admin'
import type { Push } from './push'

// The two writes that need the service role, kept apart from the rest. Both follow proof from GitHub itself: whose
// account it is (the callback) or whose push it is (the signed webhook, which has no signed-in person). If signed-in
// people could call them, anyone could claim a teammate's account and read their commits.

export async function linkGithubAccount(
  userId: string,
  account: { id: number; login: string },
  requestId?: string,
): Promise<void> {
  const { error } = await getSupabaseAdminClient(requestId, userId).rpc('link_github_account', {
    p_user_id: userId,
    p_github_id: account.id,
    p_login: account.login,
  })
  if (!error) return
  if (error.message?.includes('GITHUB_ACCOUNT_TAKEN'))
    throw new ConflictError('That GitHub account is connected to someone else.')
  if (error.code === '42501') throw new ForbiddenError('Only team members connect GitHub.')
  throw new InternalError('Could not connect GitHub.')
}

/** Keeps the commits of connected people; returns how many were new. */
export async function recordPush(push: Push, requestId?: string): Promise<number> {
  const { data, error } = await getSupabaseAdminClient(requestId).rpc('record_github_push', {
    p_sender_id: push.senderId,
    p_sender_login: push.senderLogin,
    p_repo: push.repo,
    p_commits: push.commits,
  })
  if (error) throw new InternalError('Could not record the push.')
  return data ?? 0
}
