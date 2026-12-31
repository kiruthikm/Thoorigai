import { NextResponse } from 'next/server'
import * as Sentry from '@sentry/nextjs'
import { logger } from '@/lib/logger'
import { isSignedByGithub, readPush } from '@/modules/github/push'
import { recordPush } from '@/modules/github/server-writes'
import { githubApp } from '@/modules/github/service'

const ROUTE = '/api/github/webhook'

// GitHub calls this after every push. There is no signed-in person and no browser origin, so withApi does not fit:
// GitHub's signature over the exact body is the proof of who is calling, and it is checked before anything is read.
export async function POST(request: Request) {
  const requestId = request.headers.get('x-request-id') ?? crypto.randomUUID()
  const answer = (status: number, body: Record<string, unknown>) =>
    NextResponse.json(body, { status, headers: { 'x-request-id': requestId, 'Cache-Control': 'no-store' } })

  const app = githubApp()
  if (!app) return answer(404, { error: 'Not found.' })
  const body = await request.text()
  if (!isSignedByGithub(body, request.headers.get('x-hub-signature-256'), app.webhookSecret)) {
    logger.warn({ requestId, route: ROUTE }, 'GitHub message with a wrong signature')
    return answer(401, { error: 'Wrong signature.' })
  }
  // Also "ping" and news about where the app is installed: nothing to do.
  if (request.headers.get('x-github-event') !== 'push') return answer(200, { recorded: 0 })

  try {
    const push = readPush(JSON.parse(body))
    // Never log the repository or the messages: they are private to the person.
    return answer(200, { recorded: push ? await recordPush(push, requestId) : 0 })
  } catch (error) {
    logger.error(
      { requestId, route: ROUTE, errorType: error instanceof Error ? error.name : typeof error },
      'Recording a push failed',
    )
    Sentry.withScope((scope) => {
      scope.setTag('request_id', requestId)
      scope.setTag('route', ROUTE)
      Sentry.captureException(error)
    })
    return answer(500, { error: 'Could not record the push.' })
  }
}
