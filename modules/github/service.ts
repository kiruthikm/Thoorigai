import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { clientEnv } from '@/lib/env'
import { getServerEnv } from '@/lib/env.server'
import { getCurrentProfile } from '@/lib/auth/current-profile'
import { indiaToday } from '@/lib/dates'
import { InternalError } from '@/lib/http/errors'
import { createClient } from '@/lib/supabase/server'
import { asPerson, readGithub } from './api'
import { githubDays, type GithubDays } from './lines'
import type { GithubSettings } from './types'

// The database keeps each person to their own rows (policies on github_connections and github_commits). What only the
// server may write is in server-writes.ts.

type GithubApp = { slug: string; clientId: string; clientSecret: string; webhookSecret: string }

/** The registered GitHub App, or null where it is not set up: then nothing about GitHub is shown. */
export function githubApp(): GithubApp | null {
  const env = getServerEnv()
  if (!env.GH_APP_SLUG || !env.GH_APP_CLIENT_ID || !env.GH_APP_CLIENT_SECRET || !env.GH_APP_WEBHOOK_SECRET) return null
  return {
    slug: env.GH_APP_SLUG,
    clientId: env.GH_APP_CLIENT_ID,
    clientSecret: env.GH_APP_CLIENT_SECRET,
    webhookSecret: env.GH_APP_WEBHOOK_SECRET,
  }
}

export const reposUrl = (app: GithubApp) => `https://github.com/apps/${app.slug}/installations/new`

const callbackUrl = () => new URL('/api/github/callback', clientEnv.NEXT_PUBLIC_APP_URL).toString()

/** GitHub's page where the person says yes to connecting. */
export function authorizeUrl(app: GithubApp, state: string): string {
  const url = new URL('https://github.com/login/oauth/authorize')
  url.searchParams.set('client_id', app.clientId)
  url.searchParams.set('redirect_uri', callbackUrl())
  url.searchParams.set('state', state)
  return url.toString()
}

const tokenSchema = z.object({ access_token: z.string().min(1) })
const userSchema = z.object({ id: z.number().int().positive(), login: z.string().min(1) })
const installationsSchema = z.object({ total_count: z.number() })

/**
 * Asks GitHub whose account the code belongs to. The access token is for this one visit and must not be kept: later
 * commits arrive by themselves, so nothing in the database can open anyone's GitHub.
 */
export async function identifyGithubUser(app: GithubApp, code: string) {
  const { access_token: token } = await readGithub(tokenSchema, 'https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: app.clientId,
      client_secret: app.clientSecret,
      code,
      redirect_uri: callbackUrl(),
    }),
  })
  const headers = asPerson(token)
  const user = await readGithub(userSchema, 'https://api.github.com/user', { headers })
  // Only decides which page comes next, so a failure here is not worth stopping for.
  const installations = await readGithub(installationsSchema, 'https://api.github.com/user/installations?per_page=1', {
    headers,
  }).catch(() => null)
  const hasRepos = installations === null || installations.total_count > 0
  return { token, account: { id: user.id, login: user.login }, hasRepos }
}

/** GitHub's number for the account the person connected before, or null. */
export async function connectedGithubId(supabase: SupabaseClient, userId: string): Promise<number | null> {
  const { data, error } = await supabase
    .from('github_connections')
    .select('github_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw new InternalError('Could not load your GitHub connection.')
  return data?.github_id ?? null
}

export async function disconnectGithub(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc('disconnect_github')
  if (error) throw new InternalError('Could not disconnect GitHub. Please try again.')
}

/** For the person's settings; null where GitHub is not set up. */
export async function getGithubSettings(): Promise<GithubSettings | null> {
  const app = githubApp()
  if (!app) return null
  const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()])
  const { data, error } = await supabase
    .from('github_connections')
    .select('login')
    .eq('user_id', profile.id)
    .maybeSingle()
  if (error) throw new InternalError('Could not load your GitHub connection.')
  return { login: data?.login ?? null, reposUrl: reposUrl(app) }
}

/** How many commits of today are kept for the signed-in person; null when that cannot be read. */
export async function countMyCommitsToday(): Promise<number | null> {
  const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()])
  const { count, error } = await supabase
    .from('github_commits')
    .select('sha', { count: 'exact', head: true })
    .eq('user_id', profile.id)
    .eq('work_date', indiaToday())
  return error ? null : count
}

/** The signed-in person's commits of the last days, as lines for their daily update. */
export async function getMyGithubDays(): Promise<GithubDays> {
  if (!githubApp()) return {}
  const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()])
  const { data, error } = await supabase
    .from('github_commits')
    .select('repo, message, committed_at, work_date')
    .eq('user_id', profile.id)
    .order('committed_at', { ascending: false })
    .limit(500)
  if (error) throw new InternalError('Could not load your commits.')
  return githubDays(
    (data ?? []).map((row) => ({
      repo: row.repo,
      message: row.message,
      committedAt: row.committed_at,
      workDate: row.work_date,
    })),
  )
}
