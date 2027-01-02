import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

/** The parts of GitHub's push message that are used. The message also lists changed files; those are never read. */
const pushSchema = z.object({
  ref: z.string(),
  repository: z.object({ full_name: z.string().min(1).max(200) }),
  sender: z.object({ id: z.number().int().positive(), login: z.string() }),
  commits: z
    .array(
      z.object({
        id: z.string().regex(/^[0-9a-f]{40,64}$/),
        message: z.string(),
        timestamp: z.string().refine((value) => !Number.isNaN(Date.parse(value))),
        // False when the commit was pushed before, by anyone.
        distinct: z.boolean().default(false),
        // The username is missing when the commit's email belongs to no GitHub account.
        author: z.object({ username: z.string().nullish(), email: z.string().nullish() }),
        committer: z.object({ username: z.string().nullish() }).nullish(),
      }),
    )
    .default([]),
})

export type PushedCommit = { sha: string; author: string; message: string; at: string }
export type Push = { senderId: number; senderLogin: string; repo: string; commits: PushedCommit[] }

const MERGE = /^Merge (pull request|branch|branches|remote-tracking branch|tag|commit) /

/** An address such as noreply@users.noreply.github.com is nobody's own, whichever account GitHub finds for it. */
const NOBODY = /^no-?reply@/i
/** GitHub's own name on what was merged or edited on its website. */
const WEBSITE = 'web-flow'

/** The GitHub user who made a commit, or null when its email does not say. */
export const commitAuthor = (login: string | null | undefined, email: string | null | undefined): string | null =>
  login && !NOBODY.test(email ?? '') ? login : null

/** True when the message really comes from GitHub: it is signed with the secret only GitHub and this app know. */
export function isSignedByGithub(body: string, signature: string | null, secret: string): boolean {
  if (!signature) return false
  const expected = Buffer.from(`sha256=${createHmac('sha256', secret).update(body).digest('hex')}`)
  const received = Buffer.from(signature)
  return expected.length === received.length && timingSafeEqual(expected, received)
}

/** A commit as it is kept: the first line of its message. Null for a merge, or when it names no GitHub user. */
export function keptCommit(commit: {
  sha: string
  message: string
  at: string
  author: string | null | undefined
}): PushedCommit | null {
  const message = (commit.message.trim().split(/\r?\n/, 1)[0] ?? '').trim()
  if (!commit.author || MERGE.test(message)) return null
  return {
    sha: commit.sha,
    author: commit.author,
    message: [...message].slice(0, 200).join(''),
    at: new Date(commit.at).toISOString(),
  }
}

/**
 * The commits in a push to a branch, without merges. Null when there is nothing to keep. A commit whose email names
 * nobody belongs to the person who brings it to GitHub first; merging someone's work on the website does not count.
 */
export function readPush(payload: unknown): Push | null {
  const parsed = pushSchema.safeParse(payload)
  if (!parsed.success || !parsed.data.ref.startsWith('refs/heads/')) return null
  const { repository, sender } = parsed.data
  const onWebsite = parsed.data.commits.at(-1)?.committer?.username === WEBSITE
  const commits = parsed.data.commits.flatMap(({ id, message, timestamp, author, distinct }) => {
    const pusher = distinct && !onWebsite ? sender.login : null
    const kept = keptCommit({
      sha: id,
      message,
      at: timestamp,
      author: commitAuthor(author.username, author.email) ?? pusher,
    })
    return kept ? [kept] : []
  })
  if (commits.length === 0) return null
  return { senderId: sender.id, senderLogin: sender.login, repo: repository.full_name, commits }
}
