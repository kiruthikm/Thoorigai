import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { clientEnv } from '@/lib/env'
import { getServerEnv } from '@/lib/env.server'
import { getCurrentProfile } from '@/lib/auth/current-profile'
import { addDaysIso, indiaToday } from '@/lib/dates'
import { InternalError } from '@/lib/http/errors'
import { logger } from '@/lib/logger'
import { createClient } from '@/lib/supabase/server'
import { asPerson, readGithub } from './api'
import { githubDays, githubWork, needsSummary, type GithubCommit, type GithubDays, type GithubSummary } from './lines'
import { SummaryAnswerError, writeSummaries } from './summary'
import { NO_GITHUB, type GithubSettings, type MyGithub } from './types'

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

/** The person's yes or no to having their commit messages read by the AI service that writes the summary. */
export async function setGithubSummaries(supabase: SupabaseClient, on: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_github_summaries', { p_on: on })
  if (error) throw new InternalError('Could not save your choice. Please try again.')
}

/** For the person's settings; null where GitHub is not set up. */
export async function getGithubSettings(): Promise<GithubSettings | null> {
  const app = githubApp()
  if (!app) return null
  const [profile, supabase] = await Promise.all([getCurrentProfile(), createClient()])
  const { data, error } = await supabase
    .from('github_connections')
    .select('login, summaries')
    .eq('user_id', profile.id)
    .maybeSingle()
  if (error) throw new InternalError('Could not load your GitHub connection.')
  return { login: data?.login ?? null, reposUrl: reposUrl(app), summaries: data?.summaries ?? null }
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

/** The database API may return no more than this at once. */
const ROWS = 100
const MAX_ROWS = 2000

/** Every row of a list; null when it cannot be read. */
async function allRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<T[] | null> {
  const rows: T[] = []
  while (rows.length < MAX_ROWS) {
    const { data, error } = await page(rows.length, rows.length + ROWS - 1)
    if (error) return null
    rows.push(...(data ?? []))
    if ((data ?? []).length < ROWS) break
  }
  return rows
}

async function readMyGithub(supabase: SupabaseClient) {
  const { id } = await getCurrentProfile()
  const [commits, summaries, connection] = await Promise.all([
    allRows((from, to) =>
      supabase
        .from('github_commits')
        .select('repo, message, committed_at, work_date')
        .eq('user_id', id)
        .order('committed_at', { ascending: false })
        .order('sha')
        .range(from, to),
    ),
    allRows((from, to) =>
      supabase
        .from('github_summaries')
        .select('repo, work_date, summary, messages, earlier')
        .eq('user_id', id)
        .order('work_date', { ascending: false })
        .order('repo')
        .range(from, to),
    ),
    supabase.from('github_connections').select('summaries').eq('user_id', id).maybeSingle(),
  ])
  if (!commits || !summaries || connection.error) throw new InternalError('Could not load your commits.')
  return {
    allowed: (connection.data?.summaries ?? null) as boolean | null,
    commits: commits.map((row): GithubCommit => ({
      repo: row.repo,
      message: row.message,
      committedAt: row.committed_at,
      workDate: row.work_date,
    })),
    summaries: summaries.map((row): GithubSummary => ({
      repo: row.repo,
      workDate: row.work_date,
      summary: row.summary,
      messages: row.messages,
      earlier: row.earlier,
    })),
  }
}

/** The signed-in person's commits of the last days, as lines for their daily update. */
export async function getMyGithub(): Promise<MyGithub> {
  if (!githubApp()) return NO_GITHUB
  const { allowed, commits, summaries } = await readMyGithub(await createClient())
  return { days: githubDays(commits, summaries), summaries: allowed }
}

/**
 * Writes the summaries that are missing for the two days a person can still fill in, and returns their lines. Nothing
 * is sent for someone who has not agreed. Without an answer the lines stay as they were: they are complete, only plainer.
 */
export async function summariseMyDays(
  supabase: SupabaseClient,
  token: string | null,
  requestId?: string,
): Promise<GithubDays> {
  if (!githubApp()) return {}
  const { allowed, commits, summaries } = await readMyGithub(supabase)
  const today = indiaToday()
  const open = [today, addDaysIso(today, -1)]
  const work = githubWork(commits).filter((own) => open.includes(own.workDate) && needsSummary(own, summaries))
  if (allowed !== true || work.length === 0) return githubDays(commits, summaries)

  try {
    if (!token) throw new SummaryAnswerError('no Vercel OIDC token')
    const written = await writeSummaries(
      token,
      work.map((own) => own.messages),
    )
    const lines = work.flatMap((own, i) => {
      const summary = written[i]
      return summary ? [{ work_date: own.workDate, repo: own.repo, summary, messages: own.messages.length }] : []
    })
    const { error } = await supabase.rpc('save_github_summaries', { p_lines: lines })
    if (error) throw new InternalError('Could not keep the summaries.')
  } catch (error) {
    logger.warn(
      {
        requestId,
        errorType: error instanceof Error ? error.name : typeof error,
        reason: error instanceof SummaryAnswerError ? error.reason : undefined,
      },
      'Summarising commits failed',
    )
    return githubDays(commits, summaries)
  }
  // Read again: the database knows what each summary said before, and whether the person has since said no.
  const now = await readMyGithub(supabase)
  return githubDays(now.commits, now.summaries)
}
