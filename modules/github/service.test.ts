import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.hoisted(() => {
  // lib/env validates the public variables on import.
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.co'
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_test'
  process.env.NEXT_PUBLIC_VERIFY_BASE_URL = 'https://app.example.test'
  process.env.NEXT_PUBLIC_APP_URL = 'https://app.example.test'
})
vi.mock('@/lib/auth/current-profile', () => ({ getCurrentProfile: async () => ({ id: 'u1', role: 'staff' }) }))
const db = vi.hoisted(() => ({
  reads: [] as { table: string; filters: unknown[] }[],
  answer: { data: null as unknown, error: null as { message: string } | null },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const read = { table, filters: [] as unknown[] }
      db.reads.push(read)
      const query: Record<string, unknown> = {
        eq: (...filter: unknown[]) => {
          read.filters.push(filter)
          return query
        },
        maybeSingle: async () => db.answer,
        limit: async () => db.answer,
      }
      query.select = () => query
      query.order = () => query
      return query
    },
  }),
}))

import { disconnectGithub, getGithubSettings, getMyGithubDays, githubApp, identifyGithubUser } from './service'

beforeEach(() => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only')
  vi.stubEnv('GH_APP_SLUG', 'academy-updates')
  vi.stubEnv('GH_APP_CLIENT_ID', 'client-id')
  vi.stubEnv('GH_APP_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('GH_APP_WEBHOOK_SECRET', 'hook-secret')
  db.reads.length = 0
  db.answer = { data: null, error: null }
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('the person’s GitHub settings', () => {
  it('say who they are connected as, reading only their own connection', async () => {
    db.answer = { data: { login: 'priya' }, error: null }
    expect(await getGithubSettings()).toEqual({
      login: 'priya',
      reposUrl: 'https://github.com/apps/academy-updates/installations/new',
    })
    expect(db.reads).toEqual([{ table: 'github_connections', filters: [['user_id', 'u1']] }])
  })

  it('say so when they have not connected', async () => {
    expect(await getGithubSettings()).toMatchObject({ login: null })
  })

  it('fail without showing the database’s words', async () => {
    db.answer = { data: null, error: { message: 'relation exploded' } }
    await expect(getGithubSettings()).rejects.toThrow('Could not load your GitHub connection.')
  })
})

describe('the person’s commits', () => {
  it('are their own, as lines by day', async () => {
    db.answer = {
      data: [
        { repo: 'a/site', message: 'Add menu', committed_at: '2026-12-31T06:00:00Z', work_date: '2026-12-31' },
        { repo: 'a/site', message: 'Fix logo', committed_at: '2026-12-31T05:00:00Z', work_date: '2026-12-31' },
      ],
      error: null,
    }
    expect(await getMyGithubDays()).toEqual({
      '2026-12-31': [{ text: 'site: fix logo, add menu', earlier: ['site: fix logo'] }],
    })
    expect(db.reads).toEqual([{ table: 'github_commits', filters: [['user_id', 'u1']] }])
  })

  it('are empty when there are none, and an error when they cannot be read', async () => {
    expect(await getMyGithubDays()).toEqual({})
    db.answer = { data: null, error: { message: 'relation exploded' } }
    await expect(getMyGithubDays()).rejects.toThrow('Could not load your commits.')
  })
})

it('nothing is read while the app is not set up', async () => {
  vi.stubEnv('GH_APP_WEBHOOK_SECRET', '')
  expect(githubApp()).toBeNull()
  expect(await getGithubSettings()).toBeNull()
  expect(await getMyGithubDays()).toEqual({})
  expect(db.reads).toEqual([])
})

it('connecting goes on when GitHub does not say which repositories were chosen', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.endsWith('/access_token')) return Response.json({ access_token: 'token-123' })
      if (url.endsWith('/user')) return Response.json({ id: 7, login: 'priya' })
      return new Response('down', { status: 502 })
    }),
  )
  expect(await identifyGithubUser(githubApp()!, 'code')).toEqual({ id: 7, login: 'priya', hasRepos: true })
})

it('disconnecting reports a failure', async () => {
  const rpc = vi.fn().mockResolvedValue({ error: { message: 'relation exploded' } })
  await expect(disconnectGithub({ rpc } as never)).rejects.toThrow('Could not disconnect GitHub. Please try again.')
})
