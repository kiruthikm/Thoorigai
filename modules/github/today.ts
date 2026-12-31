import 'server-only'
import { z } from 'zod'
import { indiaToday } from '@/lib/dates'
import { logger } from '@/lib/logger'
import { asPerson, GithubAnswerError, readGithub } from './api'
import { keptCommit, type PushedCommit } from './push'
import { recordPush } from './server-writes'

// GitHub only tells the app about pushes made after a repository was chosen. What the person pushed earlier today is
// asked for once, while they connect, with the access they have just given. That access is not kept.

const installationsSchema = z.object({
  installations: z.array(z.object({ id: z.number(), suspended_at: z.string().nullish() })),
})
const reposSchema = z.object({
  repositories: z.array(z.object({ full_name: z.string(), pushed_at: z.string().nullish() })),
})
const activitySchema = z.array(
  z.object({ ref: z.string(), after: z.string(), timestamp: z.string(), activity_type: z.string() }),
)
const commitsSchema = z.array(
  z.object({
    sha: z.string(),
    commit: z.object({ message: z.string(), committer: z.object({ date: z.string() }) }),
    author: z.object({ login: z.string().optional() }).nullable(),
  }),
)

const PAGE = 100
const MAX_PAGES = 10
/** The most recently pushed ones; nobody works in more on one day. */
const MAX_REPOS = 30
const MAX_BRANCHES = 10

type Account = { id: number; login: string }

/** Keeps what the person pushed today, in every repository they let the app read. False when some of it is missing. */
export async function addTodaysCommits(token: string, account: Account, requestId?: string): Promise<boolean> {
  const since = new Date(`${indiaToday()}T00:00:00+05:30`)
  const signal = AbortSignal.timeout(20_000)
  const ask = <T>(schema: z.ZodType<T>, path: string) =>
    readGithub(schema, `https://api.github.com${path}`, { headers: asPerson(token), signal })
  const login = encodeURIComponent(account.login)

  const reposOf = async (installation: number) => {
    const repos: z.infer<typeof reposSchema>['repositories'] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const path = `/user/installations/${installation}/repositories?per_page=${PAGE}&page=${page}`
      const { repositories } = await ask(reposSchema, path)
      repos.push(...repositories)
      if (repositories.length < PAGE) break
    }
    return repos
  }

  const addRepo = async (repo: string) => {
    // Commits are listed per branch, and most work is not on the main one: first see where the person pushed today.
    const activity = await ask(
      activitySchema,
      `/repos/${repo}/activity?actor=${login}&time_period=day&per_page=${PAGE}`,
    )
    const heads = new Map<string, string>()
    for (const { ref, after, timestamp, activity_type: type } of activity) {
      // The newest comes first. A branch that is deleted by now still has its last push in the list.
      if (type === 'branch_deletion' || !ref.startsWith('refs/heads/') || Date.parse(timestamp) < since.getTime())
        continue
      if (!heads.has(ref) && heads.size < MAX_BRANCHES) heads.set(ref, after)
    }
    const lists = await Promise.all(
      [...new Set(heads.values())].map((sha) =>
        ask(
          commitsSchema,
          `/repos/${repo}/commits?sha=${sha}&author=${login}&since=${since.toISOString()}&per_page=${PAGE}`,
        ),
      ),
    )
    const commits = new Map<string, PushedCommit>()
    for (const { sha, commit, author } of lists.flat()) {
      const kept = keptCommit({ sha, message: commit.message, at: commit.committer.date, author: author?.login })
      if (kept) commits.set(sha, kept)
    }
    if (commits.size > 0) {
      await recordPush(
        { senderId: account.id, senderLogin: account.login, repo, commits: [...commits.values()] },
        requestId,
      )
    }
  }

  let complete = true
  // One repository or organisation that does not answer must not cost the person the others.
  const settle = async <T>(work: Promise<T>[]): Promise<T[]> => {
    const done: T[] = []
    for (const result of await Promise.allSettled(work)) {
      if (result.status === 'fulfilled') done.push(result.value)
      else {
        complete = false
        const error: unknown = result.reason
        logger.warn(
          {
            requestId,
            errorType: error instanceof Error ? error.name : typeof error,
            reason: error instanceof GithubAnswerError ? error.reason : undefined,
          },
          'Loading today’s commits failed',
        )
      }
    }
    return done
  }

  const [found] = await settle([ask(installationsSchema, `/user/installations?per_page=${PAGE}`)])
  const active = (found?.installations ?? []).filter((installation) => !installation.suspended_at)
  const repos = (await settle(active.map(({ id }) => reposOf(id)))).flat()
  const pushedToday = repos
    .map(({ full_name: name, pushed_at: at }) => ({ name, at: at ? Date.parse(at) : 0 }))
    .filter(({ at }) => at >= since.getTime())
    .sort((a, b) => b.at - a.at)
    .slice(0, MAX_REPOS)
  await settle(pushedToday.map(({ name }) => addRepo(name)))
  return complete
}
