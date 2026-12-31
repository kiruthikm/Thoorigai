import 'server-only'
import { z } from 'zod'
import { InternalError } from '@/lib/http/errors'

/** GitHub said no; `reason` is for our log, so a wrong setup can be told apart from a bad moment. */
export class GithubAnswerError extends InternalError {
  constructor(readonly reason: string) {
    super('GitHub did not answer as expected.')
  }
}

// Only GitHub's short code (such as incorrect_client_credentials) is kept: the rest of an answer may hold a token.
// The path is kept only where it is the same for everyone, because others name a person's private repository.
function refusal(url: string, status: number, body: unknown) {
  const code = z.object({ error: z.string().regex(/^[a-z_]{1,60}$/) }).safeParse(body)
  const path = new URL(url).pathname.replace(/^\/repos\/.*\//, '/repos/…/')
  return new GithubAnswerError(`${path} ${status} ${code.success ? code.data.error : 'no reason given'}`)
}

export async function readGithub<T>(schema: z.ZodType<T>, url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(8000), ...init, cache: 'no-store' })
  // GitHub answers 200 with an error body for a used or wrong code; the schema refuses that too.
  const body: unknown = await response.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!response.ok || !parsed.success) throw refusal(url, response.status, body)
  return parsed.data
}

/** For asking api.github.com as the person who just said yes. */
export const asPerson = (token: string) => ({
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'User-Agent': 'daily-updates-app',
  'X-GitHub-Api-Version': '2022-11-28',
})
