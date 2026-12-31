import { randomBytes } from 'node:crypto'
import { NextResponse } from 'next/server'
import { withApi } from '@/lib/http/handler'
import { NotFoundError } from '@/lib/http/errors'
import { rolesFor } from '@/lib/auth/permissions'
import { authorizeUrl, githubApp } from '@/modules/github/service'
import { STATE_COOKIE } from '@/modules/github/state'

// Sends the person to GitHub to say yes. The random state comes back with them, so an answer that was not started
// here (someone else's link) is refused.
export const GET = withApi({ roles: rolesFor('updates', 'create') }, () => {
  const app = githubApp()
  if (!app) throw new NotFoundError('GitHub is not set up.')
  const state = randomBytes(32).toString('hex')
  const response = NextResponse.redirect(authorizeUrl(app, state))
  response.headers.set('Cache-Control', 'no-store')
  response.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    // Lax, because the person comes back by following a link from github.com.
    sameSite: 'lax',
    path: '/api/github',
    maxAge: 600,
  })
  return response
})
