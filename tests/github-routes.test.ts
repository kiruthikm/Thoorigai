import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
// Signing in and roles are covered by the withApi tests; here each route's own work is.
vi.mock('@/lib/http/handler', () => ({
  withApi: (options: unknown, handler: (context: unknown) => unknown) => Object.assign(handler, { options }),
  apiResult: (data: unknown) => ({ data }),
}))
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: log }))
vi.mock('@sentry/nextjs', () => ({ withScope: vi.fn(), captureException: vi.fn() }))
vi.hoisted(() => {
  // lib/env validates the public variables on import.
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
  process.env.NEXT_PUBLIC_VERIFY_BASE_URL = 'https://app.example.test'
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test'
})
const jar = vi.hoisted(() => ({ state: undefined as string | undefined }))
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (jar.state === undefined ? undefined : { value: jar.state }) }),
}))
const rpc = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/admin', () => ({ getSupabaseAdminClient: () => ({ rpc }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/current-profile', () => ({ getCurrentProfile: vi.fn() }))

import { GET as connect } from '@/app/api/github/connect/route'
import { GET as callback } from '@/app/api/github/callback/route'
import { DELETE as disconnect } from '@/app/api/github/route'
import { POST as webhook } from '@/app/api/github/webhook/route'

type Route = ((context: Record<string, unknown>) => Promise<Response>) & { options: { roles: string[] } }
const route = (handler: unknown) => handler as Route

const github = vi.fn()
const connection = vi.fn()
const own = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: connection }) }) }) }
const answers = (over: Record<string, () => Response> = {}) => {
  const all: Record<string, () => Response> = {
    'https://github.com/login/oauth/access_token': () => Response.json({ access_token: 'token-123' }),
    'https://api.github.com/user': () => Response.json({ id: 7, login: 'priya' }),
    'https://api.github.com/user/installations?per_page=1': () => Response.json({ total_count: 1 }),
    'https://api.github.com/user/installations?per_page=100': () => Response.json({ installations: [] }),
    ...over,
  }
  github.mockImplementation(async (url: string) => all[url]())
}

beforeEach(() => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only')
  vi.stubEnv('GH_APP_SLUG', 'academy-updates')
  vi.stubEnv('GH_APP_CLIENT_ID', 'client-id')
  vi.stubEnv('GH_APP_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('GH_APP_WEBHOOK_SECRET', 'hook-secret')
  vi.stubGlobal('fetch', github)
  answers()
  rpc.mockReset().mockResolvedValue({ data: null, error: null })
  connection.mockReset().mockResolvedValue({ data: null, error: null })
  jar.state = 'state-1'
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('connecting', () => {
  it('is open to the whole team', () => {
    for (const handler of [connect, callback, disconnect]) {
      expect([...route(handler).options.roles].sort()).toEqual(['admin', 'moderator', 'staff'])
    }
  })

  it('sends the person to GitHub with a random state that is also kept in a cookie', async () => {
    const response = await route(connect)({})
    const to = new URL(response.headers.get('location')!)
    expect(to.origin + to.pathname).toBe('https://github.com/login/oauth/authorize')
    expect(to.searchParams.get('redirect_uri')).toBe('https://app.example.test/api/github/callback')
    const state = to.searchParams.get('state')!
    expect(state).toMatch(/^[0-9a-f]{64}$/)
    const cookie = response.headers.get('set-cookie')!
    expect(cookie).toContain(`github_connect_state=${state}`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=lax/i)
  })

  it.each(['SLUG', 'CLIENT_ID', 'CLIENT_SECRET', 'WEBHOOK_SECRET'])(
    'is off while GH_APP_%s is missing',
    async (key) => {
      vi.stubEnv(`GH_APP_${key}`, '')
      await expect(async () => route(connect)({})).rejects.toMatchObject({ status: 404 })
    },
  )
})

describe('coming back from GitHub', () => {
  const back = async (query: string) => {
    const response = await route(callback)({
      request: new Request(`https://app.example.test/api/github/callback?${query}`),
      requestId: 'r1',
      user: { id: 'u1' },
      supabase: own,
    })
    // The state is for one use.
    expect(response.headers.get('set-cookie')).toMatch(/github_connect_state=;.*Max-Age=0/i)
    return response.headers.get('location')
  }
  const settings = (result: string) => `https://app.example.test/settings/user?github=${result}`

  it('links the account GitHub names, not one from the address', async () => {
    expect(await back('state=state-1&code=abc&login=someone-else')).toBe(settings('today'))
    expect(rpc).toHaveBeenCalledWith('link_github_account', { p_user_id: 'u1', p_github_id: 7, p_login: 'priya' })
    expect(JSON.stringify(rpc.mock.calls)).not.toContain('token-123')
  })

  it('goes on to choosing repositories when there are none yet', async () => {
    answers({ 'https://api.github.com/user/installations?per_page=1': () => Response.json({ total_count: 0 }) })
    expect(await back('state=state-1&code=abc')).toBe('https://github.com/apps/academy-updates/installations/new')
  })

  it('says so when some of today’s commits are missing: the person is connected all the same', async () => {
    answers({ 'https://api.github.com/user/installations?per_page=100': () => new Response('down', { status: 502 }) })
    expect(await back('state=state-1&code=abc')).toBe(settings('partly'))
    expect(rpc).toHaveBeenCalledOnce()
  })

  it('never swaps the connected account for another one', async () => {
    connection.mockResolvedValue({ data: { github_id: 7 }, error: null })
    expect(await back('state=state-1&code=abc')).toBe(settings('today'))
    rpc.mockClear()
    connection.mockResolvedValue({ data: { github_id: 8 }, error: null })
    expect(await back('state=state-1&code=abc')).toBe(settings('other'))
    connection.mockResolvedValue({ data: null, error: { message: 'down' } })
    expect(await back('state=state-1&code=abc')).toBe(settings('failed'))
    expect(rpc).not.toHaveBeenCalled()
  })

  it('refuses an answer that was not started here', async () => {
    expect(await back('state=other&code=abc')).toBe(settings('failed'))
    jar.state = undefined
    expect(await back('code=abc')).toBe(settings('failed'))
    expect(github).not.toHaveBeenCalled()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('says so when the person said no, the code is wrong, or the account is taken', async () => {
    expect(await back('state=state-1&error=access_denied')).toBe(settings('cancelled'))
    answers({
      'https://github.com/login/oauth/access_token': () => Response.json({ error: 'bad_verification_code' }),
    })
    expect(await back('state=state-1&code=old')).toBe(settings('failed'))
    expect(rpc).not.toHaveBeenCalled()
    answers()
    rpc.mockResolvedValue({ data: null, error: { code: '23505', message: 'GITHUB_ACCOUNT_TAKEN: x' } })
    expect(await back('state=state-1&code=abc')).toBe(settings('taken'))
  })

  it.each([
    [
      'its short code',
      () => Response.json({ error: 'incorrect_client_credentials', error_description: 'Long words' }),
      '/login/oauth/access_token 200 incorrect_client_credentials',
    ],
    [
      'nothing else it said',
      () => Response.json({ error: 'token-123 was refused', access_token: 5 }, { status: 400 }),
      '/login/oauth/access_token 400 no reason given',
    ],
    ['that it gave none', () => new Response('down', { status: 502 }), '/login/oauth/access_token 502 no reason given'],
  ])('logs why GitHub refused: %s', async (_, answer, reason) => {
    answers({ 'https://github.com/login/oauth/access_token': answer })
    expect(await back('state=state-1&code=secret-code')).toBe(settings('failed'))
    expect(log.warn).toHaveBeenCalledWith(expect.objectContaining({ reason }), 'Connecting GitHub failed')
    expect(JSON.stringify(log.warn.mock.calls)).not.toMatch(/token-123|secret-code|client-secret|Long words/)
  })
})

describe('disconnecting', () => {
  it('removes the caller’s own connection', async () => {
    const own = vi.fn().mockResolvedValue({ error: null })
    await route(disconnect)({ supabase: { rpc: own } })
    expect(own).toHaveBeenCalledWith('disconnect_github')
  })
})

describe('a push from GitHub', () => {
  const body = JSON.stringify({
    ref: 'refs/heads/main',
    repository: { full_name: 'academy/private-repo' },
    sender: { id: 7, login: 'priya' },
    commits: [
      {
        id: 'a'.repeat(40),
        message: 'Private words',
        timestamp: '2026-12-31T10:00:00+05:30',
        author: { username: 'priya' },
      },
    ],
  })
  const send = (over: { signature?: string; event?: string; body?: string } = {}) => {
    const text = over.body ?? body
    const signature = `sha256=${createHmac('sha256', 'hook-secret').update(text).digest('hex')}`
    return webhook(
      new Request('https://app.example.test/api/github/webhook', {
        method: 'POST',
        body: text,
        headers: { 'x-github-event': over.event ?? 'push', 'x-hub-signature-256': over.signature ?? signature },
      }),
    )
  }

  it('is recorded when the signature is right', async () => {
    rpc.mockResolvedValue({ data: 1, error: null })
    const response = await send()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ recorded: 1 })
    expect(rpc).toHaveBeenCalledWith('record_github_push', {
      p_sender_id: 7,
      p_sender_login: 'priya',
      p_repo: 'academy/private-repo',
      p_commits: [{ sha: 'a'.repeat(40), author: 'priya', message: 'Private words', at: '2026-12-31T04:30:00.000Z' }],
    })
  })

  it('is refused with a wrong signature, before anything is read', async () => {
    expect((await send({ signature: 'sha256=00' })).status).toBe(401)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('other messages are answered and ignored', async () => {
    expect(await (await send({ event: 'ping', body: '{"zen":"x"}' })).json()).toEqual({ recorded: 0 })
    expect(rpc).not.toHaveBeenCalled()
  })

  it('a failure is reported to GitHub without private words in the answer or the log', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'Private words exploded' } })
    const response = await send()
    expect(response.status).toBe(500)
    const said = JSON.stringify([await response.json(), log.error.mock.calls, log.warn.mock.calls])
    expect(said).not.toContain('Private words')
    expect(said).not.toContain('private-repo')
  })

  it('is not there when the app is not set up', async () => {
    for (const key of ['SLUG', 'CLIENT_ID', 'CLIENT_SECRET', 'WEBHOOK_SECRET']) vi.stubEnv(`GH_APP_${key}`, '')
    expect((await send()).status).toBe(404)
  })
})
