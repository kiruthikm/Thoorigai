import 'server-only'
import { z } from 'zod'
import { indiaToday } from '@/lib/dates'
import { logger } from '@/lib/logger'
import { asPerson, GithubAnswerError, readGithub } from './api'
import { commitAuthor, keptCommit, type PushedCommit } from './push'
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
  z.object({
    ref: z.string(),
    after: z.string(),
    timestamp: z.string(),
    activity_type: z.string(),
    actor: z.object({ login: z.string() }).nullish(),
  }),
)
const commitsSchema = z.array(
  z.object({
    sha: z.string(),
    commit: z.object({
      message: z.string(),
      author: z.object({ email: z.string().nullish() }).nullish(),
      committer: z.object({ date: z.string() }),
    }),
    author: z.object({ login: z.string().optional() }).nullable(),
  }),
)

const PAGE = 100
const MAX_PAGES = 10
// Nothing is left out for being too much: these only keep GitHub from being asked everything at the same moment.
const REPOS_AT_ONCE = 10
const BRANCHES_AT_ONCE = 10

type Account = { id: number; login: string }

/** Keeps what the person pushed today, in every repository they let the app read. False when some of it is missing. */
export async function addTodaysCommits(token: string, account: Account, requestId?: string): Promise<boolean> {
  const since = new Date(`${indiaToday()}T00:00:00+05:30`)
  const signal = AbortSignal.timeout(20_000)
  const ask = <T>(schema: z.ZodType<T>, path: string) =>
    readGithub(schema, `https://api.github.com${path}`, { headers: asPerson(token), signal })
  const login = encodeURIComponent(account.login)
  let complete = true
  // One branch, repository or organisation that does not answer must not cost the person the others.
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

  /** Everyone's commits of today on one branch: a search by author would miss those whose email names nobody. */
  const commitsOf = async (repo: string, head: string) => {
    const commits: z.infer<typeof commitsSchema> = []
    for (let page = 1; page <= MAX_PAGES; page++) {
      const path = `/repos/${repo}/commits?sha=${head}&since=${since.toISOString()}&per_page=${PAGE}&page=${page}`
      const found = await ask(commitsSchema, path)
      commits.push(...found)
      if (found.length < PAGE) break
    }
    return commits
  }

  const isMe = (name: string) => name.toLowerCase() === account.login.toLowerCase()

  /** Whether everything pushed to the repository today came from this person; robots do not count. */
  const pushedAlone = async (repo: string) => {
    const [everyone] = await settle([ask(activitySchema, `/repos/${repo}/activity?time_period=day&per_page=${PAGE}`)])
    return (
      everyone !== undefined &&
      everyone.every(
        ({ actor, timestamp }) =>
          Date.parse(timestamp) < since.getTime() || (actor && (isMe(actor.login) || actor.login.endsWith('[bot]'))),
      )
    )
  }

  const addRepo = async (repo: string) => {
    // Commits are listed per branch, and most work is not on the main one: first see where the person pushed today.
    const activity = await ask(
      activitySchema,
      `/repos/${repo}/activity?actor=${login}&time_period=day&per_page=${PAGE}`,
    )
    // The list ends at a full page. Branches that were only pushed to before that are missing.
    const oldest = activity.at(-1)
    if (activity.length === PAGE && oldest && Date.parse(oldest.timestamp) >= since.getTime()) complete = false
    const heads = new Map<string, string>()
    for (const { ref, after, timestamp, activity_type: type } of activity) {
      // The newest comes first. A branch that is deleted by now still has its last push in the list.
      if (type === 'branch_deletion' || !ref.startsWith('refs/heads/') || Date.parse(timestamp) < since.getTime())
        continue
      if (!heads.has(ref)) heads.set(ref, after)
    }
    const found = new Map<string, z.infer<typeof commitsSchema>[number]>()
    const branches = [...new Set(heads.values())]
    for (let i = 0; i < branches.length; i += BRANCHES_AT_ONCE) {
      const lists = await settle(branches.slice(i, i + BRANCHES_AT_ONCE).map((head) => commitsOf(repo, head)))
      for (const commit of lists.flat()) found.set(commit.sha, commit)
    }
    const authored = [...found.values()].map(({ sha, commit, author }) => ({
      sha,
      message: commit.message,
      at: commit.committer.date,
      author: commitAuthor(author?.login, commit.author?.email),
    }))
    // A commit that names nobody is this person's when nobody else can have brought it.
    const unnamed = authored.some(({ author }) => author === null) && (await pushedAlone(repo)) ? account.login : null
    const commits = authored.flatMap((commit): PushedCommit[] => {
      const author = commit.author ?? unnamed
      const kept = author && isMe(author) ? keptCommit({ ...commit, author }) : null
      return kept ? [kept] : []
    })
    if (commits.length > 0) {
      await recordPush({ senderId: account.id, senderLogin: account.login, repo, commits }, requestId)
    }
  }

  const [found] = await settle([ask(installationsSchema, `/user/installations?per_page=${PAGE}`)])
  const active = (found?.installations ?? []).filter((installation) => !installation.suspended_at)
  const repos = (await settle(active.map(({ id }) => reposOf(id)))).flat()
  const pushedToday = repos
    .map(({ full_name: name, pushed_at: at }) => ({ name, at: at ? Date.parse(at) : 0 }))
    .filter(({ at }) => at >= since.getTime())
    .sort((a, b) => b.at - a.at)
  for (let i = 0; i < pushedToday.length; i += REPOS_AT_ONCE) {
    await settle(pushedToday.slice(i, i + REPOS_AT_ONCE).map(({ name }) => addRepo(name)))
  }
  return complete
}
