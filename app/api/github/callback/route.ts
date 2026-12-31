import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { withApi } from '@/lib/http/handler'
import { ConflictError } from '@/lib/http/errors'
import { rolesFor } from '@/lib/auth/permissions'
import { clientEnv } from '@/lib/env'
import { logger } from '@/lib/logger'
import { linkGithubAccount } from '@/modules/github/server-writes'
import { GithubAnswerError, githubApp, identifyGithubUser, reposUrl } from '@/modules/github/service'
import { STATE_COOKIE } from '@/modules/github/state'
import type { GithubResult } from '@/modules/github/types'

function leave(url: string) {
  const response = NextResponse.redirect(url)
  response.headers.set('Cache-Control', 'no-store')
  response.cookies.set(STATE_COOKIE, '', { path: '/api/github', maxAge: 0 })
  return response
}

const settings = (result: GithubResult) =>
  leave(new URL(`/settings/user?github=${result}`, clientEnv.NEXT_PUBLIC_APP_URL).toString())

// Where GitHub sends the person back. This is a page visit, so every outcome ends on a page, not on an error message
// in JSON.
export const GET = withApi({ roles: rolesFor('updates', 'create') }, async ({ request, requestId, user }) => {
  const params = new URL(request.url).searchParams
  const expected = (await cookies()).get(STATE_COOKIE)?.value
  const app = githubApp()
  if (!app || !expected || params.get('state') !== expected) return settings('failed')
  if (params.get('error') === 'access_denied') return settings('cancelled')
  const code = params.get('code')
  if (!code) return settings('failed')

  try {
    const account = await identifyGithubUser(app, code)
    await linkGithubAccount(user!.id, account, requestId)
    // Without a repository to read there is nothing to show, so that is the next step.
    return account.hasRepos ? settings('connected') : leave(reposUrl(app))
  } catch (error) {
    if (error instanceof ConflictError) return settings('taken')
    logger.warn(
      {
        requestId,
        route: '/api/github/callback',
        errorType: error instanceof Error ? error.name : typeof error,
        reason: error instanceof GithubAnswerError ? error.reason : undefined,
      },
      'Connecting GitHub failed',
    )
    return settings('failed')
  }
})
