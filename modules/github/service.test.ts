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
const log = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: log }))
const write = vi.hoisted(() => vi.fn())
vi.mock('./summary', async (original) => ({ ...(await original<object>()), writeSummaries: write }))
type Answer = { data: unknown; error: { message: string } | null; count?: number }
const db = vi.hoisted(() => ({
  reads: [] as { table: string; filters: unknown[] }[],
  answer: { data: null, error: null } as Answer,
  /** Tables that answer with something of their own. */
  tables: {} as Record<string, Answer>,
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: (table: string) => {
      const read = { table, filters: [] as unknown[] }
      db.reads.push(read)
      const answer = () => db.tables[table] ?? db.answer
      const query: Record<string, unknown> = {
        eq: (...filter: unknown[]) => {
          read.filters.push(filter)
          return query
        },
        maybeSingle: async () => answer(),
        range: async (from: number, to: number) => {
          const { data, error } = answer()
          return { data: Array.isArray(data) ? data.slice(from, to + 1) : data, error }
        },
        // A count is awaited straight after its filters.
        then: (done: (answer: unknown) => unknown) => Promise.resolve(answer()).then(done),
      }
      query.select = () => query
      query.order = () => query
      return query
    },
  }),
}))

import {
  connectedGithubId,
  countMyCommitsToday,
  disconnectGithub,
  getGithubSettings,
  getMyGithub,
  githubApp,
  identifyGithubUser,
  setGithubSummaries,
  summariseMyDays,
} from './service'
import { SummaryAnswerError } from './summary'
import { createClient } from '@/lib/supabase/server'

beforeEach(() => {
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'test-only')
  vi.stubEnv('GH_APP_SLUG', 'academy-updates')
  vi.stubEnv('GH_APP_CLIENT_ID', 'client-id')
  vi.stubEnv('GH_APP_CLIENT_SECRET', 'client-secret')
  vi.stubEnv('GH_APP_WEBHOOK_SECRET', 'hook-secret')
  db.reads.length = 0
  db.answer = { data: null, error: null }
  db.tables = {}
  write.mockReset()
  log.warn.mockClear()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const commit = (repo: string, message: string, day: string, hour = '05') => ({
  repo,
  message,
  committed_at: `${day}T${hour}:00:00Z`,
  work_date: day,
})
const summary = (repo: string, text: string, day: string, messages = 1) => ({
  repo,
  work_date: day,
  summary: text,
  messages,
  earlier: [],
})
/** What the database holds for the person. */
function has(kept: { allowed?: boolean | null; commits?: unknown[]; summaries?: unknown[] }) {
  db.tables = {
    github_commits: { data: kept.commits ?? [], error: null },
    github_summaries: { data: kept.summaries ?? [], error: null },
    github_connections: { data: { summaries: kept.allowed ?? null }, error: null },
  }
}

describe('the person’s GitHub settings', () => {
  it('say who they are connected as, reading only their own connection', async () => {
    db.answer = { data: { login: 'priya', summaries: false }, error: null }
    expect(await getGithubSettings()).toEqual({
      login: 'priya',
      reposUrl: 'https://github.com/apps/academy-updates/installations/new',
      summaries: false,
    })
    expect(db.reads).toEqual([{ table: 'github_connections', filters: [['user_id', 'u1']] }])
  })

  it('say so when they have not connected', async () => {
    expect(await getGithubSettings()).toMatchObject({ login: null, summaries: null })
  })

  it('fail without showing the database’s words', async () => {
    db.answer = { data: null, error: { message: 'relation exploded' } }
    await expect(getGithubSettings()).rejects.toThrow('Could not load your GitHub connection.')
  })
})

describe('the person’s commits', () => {
  it('are their own, as lines by day', async () => {
    has({
      commits: [commit('a/site', 'Add menu', '2026-12-31', '06'), commit('a/site', 'Fix logo', '2026-12-31', '05')],
    })
    expect(await getMyGithub()).toEqual({
      days: { '2026-12-31': [{ text: 'site: fix logo, add menu', earlier: ['site: fix logo'], unsummarised: true }] },
      summaries: null,
    })
    expect(db.reads).toEqual(
      ['github_commits', 'github_summaries', 'github_connections'].map((table) => ({
        table,
        filters: [['user_id', 'u1']],
      })),
    )
  })

  it('are all read, however many there are', async () => {
    const commits = Array.from({ length: 230 }, (_, i) => commit(`a/repo-${i % 23}`, `Change ${i}`, '2026-12-31'))
    has({ commits })
    const lines = (await getMyGithub()).days['2026-12-31']
    expect(lines).toHaveLength(23)
    expect(db.reads.filter(({ table }) => table === 'github_commits')).toHaveLength(3)
  })

  it('read as their summary where one was written', async () => {
    has({
      allowed: true,
      commits: [commit('a/site', 'Add menu', '2026-12-31')],
      summaries: [summary('a/site', 'Added a menu', '2026-12-31')],
    })
    expect(await getMyGithub()).toEqual({
      days: { '2026-12-31': [{ text: 'site: Added a menu', earlier: ['site: add menu'] }] },
      summaries: true,
    })
  })

  it('of today are counted, and a failure is not taken for none', async () => {
    db.answer = { data: null, error: null, count: 4 }
    expect(await countMyCommitsToday()).toBe(4)
    expect(db.reads[0].filters).toEqual([
      ['user_id', 'u1'],
      ['work_date', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)],
    ])
    db.answer = { data: null, error: { message: 'relation exploded' } }
    expect(await countMyCommitsToday()).toBeNull()
  })

  it('are empty when there are none, and an error when they cannot be read', async () => {
    expect(await getMyGithub()).toEqual({ days: {}, summaries: null })
    for (const table of ['github_commits', 'github_summaries', 'github_connections']) {
      db.tables = { [table]: { data: null, error: { message: 'relation exploded' } } }
      await expect(getMyGithub()).rejects.toThrow('Could not load your commits.')
    }
  })
})

describe('writing the missing summaries', () => {
  const save = vi.fn()
  const run = async (token: string | null = 'oidc-1') =>
    summariseMyDays({ ...(await createClient()), rpc: save } as never, token, 'r1')
  const plain = { '2026-12-31': [{ text: 'site: add menu', earlier: [], unsummarised: true }] }

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2026-12-31T12:00:00+05:30'), toFake: ['Date'] })
    save.mockReset().mockResolvedValue({ error: null })
    has({ allowed: true, commits: [commit('a/site', 'Add menu', '2026-12-31')] })
  })

  it('happens for today and yesterday, where there is something to say, and shows what was kept', async () => {
    const commits = [
      commit('a/site', 'Add menu', '2026-12-31', '05'),
      commit('a/site', 'Fix logo', '2026-12-31', '06'),
      commit('a/app', 'Add login', '2026-12-30'),
      commit('a/app', 'Too late to fill in', '2026-12-29'),
      commit('a/notes', 'wip', '2026-12-31'),
      commit('a/done', 'Add page', '2026-12-31'),
    ]
    const done = summary('a/done', 'Added a page', '2026-12-31')
    has({ allowed: true, commits, summaries: [done] })
    write.mockResolvedValue(['Added a login page', 'Added a menu and fixed the logo'])
    save.mockImplementation(async () => {
      const site = summary('a/site', 'Added a menu and fixed the logo', '2026-12-31', 2)
      has({ allowed: true, commits, summaries: [done, site, summary('a/app', 'Added a login page', '2026-12-30')] })
      return { error: null }
    })

    const days = await run()
    expect(write).toHaveBeenCalledExactlyOnceWith('oidc-1', [['Add login'], ['Add menu', 'Fix logo']])
    expect(save).toHaveBeenCalledExactlyOnceWith('save_github_summaries', {
      p_lines: [
        { work_date: '2026-12-30', repo: 'a/app', summary: 'Added a login page', messages: 1 },
        { work_date: '2026-12-31', repo: 'a/site', summary: 'Added a menu and fixed the logo', messages: 2 },
      ],
    })
    expect(days['2026-12-30'].map((line) => line.text)).toEqual(['app: Added a login page'])
    expect(days['2026-12-31'].map((line) => line.text).sort()).toEqual([
      'Worked on notes',
      'done: Added a page',
      'site: Added a menu and fixed the logo',
    ])
  })

  it.each([null, false])('sends nothing for someone whose answer is %s', async (allowed) => {
    has({ allowed, commits: [commit('a/site', 'Add menu', '2026-12-31')] })
    expect(await run()).toEqual(plain)
    expect(write).not.toHaveBeenCalled()
    expect(save).not.toHaveBeenCalled()
  })

  it('sends nothing when every summary is there', async () => {
    const one = summary('a/site', 'Added a menu', '2026-12-31')
    has({ allowed: true, commits: [commit('a/site', 'Add menu', '2026-12-31')], summaries: [one] })
    expect((await run())['2026-12-31'][0].text).toBe('site: Added a menu')
    expect(write).not.toHaveBeenCalled()
  })

  it('asks for every repository', async () => {
    const commits = Array.from({ length: 24 }, (_, i) =>
      commit(`a/repo-${i}`, `Change ${i}`, '2026-12-31', String(i).padStart(2, '0')),
    )
    has({ allowed: true, commits })
    write.mockResolvedValue([])
    await run()
    const groups = write.mock.calls[0][1]
    expect(groups).toEqual(commits.map(({ message }) => [message]))
  })

  it('keeps the plain line of a repository without a usable sentence', async () => {
    write.mockResolvedValue([null])
    expect(await run()).toEqual(plain)
    expect(save).toHaveBeenCalledWith('save_github_summaries', { p_lines: [] })
  })

  it.each([
    ['there is no token', async () => run(null), 'no Vercel OIDC token'],
    [
      'the AI service refuses',
      async () => {
        write.mockRejectedValue(new SummaryAnswerError('402 insufficient_funds'))
        return run()
      },
      '402 insufficient_funds',
    ],
    [
      'the summaries cannot be kept',
      async () => {
        write.mockResolvedValue(['Added a menu'])
        save.mockResolvedValue({ error: { message: 'Add menu exploded' } })
        return run()
      },
      undefined,
    ],
  ])('keeps the plain lines when %s, and logs why without the person’s words', async (_, attempt, reason) => {
    expect(await attempt()).toEqual(plain)
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ requestId: 'r1', reason }),
      'Summarising commits failed',
    )
    expect(JSON.stringify(log.warn.mock.calls)).not.toMatch(/menu|a\/site|oidc-1/i)
  })
})

it('nothing is read while the app is not set up', async () => {
  vi.stubEnv('GH_APP_WEBHOOK_SECRET', '')
  expect(githubApp()).toBeNull()
  expect(await getGithubSettings()).toBeNull()
  expect(await getMyGithub()).toEqual({ days: {}, summaries: null })
  expect(await summariseMyDays(await createClient(), 'oidc-1')).toEqual({})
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
  expect(await identifyGithubUser(githubApp()!, 'code')).toEqual({
    token: 'token-123',
    account: { id: 7, login: 'priya' },
    hasRepos: true,
  })
})

it('the account connected before is the person’s own, and a failure is not taken for none', async () => {
  const supabase = await createClient()
  expect(await connectedGithubId(supabase, 'u1')).toBeNull()
  db.answer = { data: { github_id: 7 }, error: null }
  expect(await connectedGithubId(supabase, 'u1')).toBe(7)
  expect(db.reads.at(-1)).toEqual({ table: 'github_connections', filters: [['user_id', 'u1']] })
  db.answer = { data: null, error: { message: 'relation exploded' } }
  await expect(connectedGithubId(supabase, 'u1')).rejects.toThrow('Could not load your GitHub connection.')
})

it('disconnecting reports a failure', async () => {
  const rpc = vi.fn().mockResolvedValue({ error: { message: 'relation exploded' } })
  await expect(disconnectGithub({ rpc } as never)).rejects.toThrow('Could not disconnect GitHub. Please try again.')
})

it('the answer about summaries is saved, and a failure is reported', async () => {
  const rpc = vi.fn().mockResolvedValue({ error: null })
  await setGithubSummaries({ rpc } as never, false)
  expect(rpc).toHaveBeenCalledWith('set_github_summaries', { p_on: false })
  rpc.mockResolvedValue({ error: { message: 'relation exploded' } })
  await expect(setGithubSummaries({ rpc } as never, true)).rejects.toThrow('Could not save your choice.')
})
