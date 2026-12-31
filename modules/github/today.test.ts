import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const log = vi.hoisted(() => ({ warn: vi.fn() }))
vi.mock('@/lib/logger', () => ({ logger: log }))
const recordPush = vi.hoisted(() => vi.fn())
vi.mock('./server-writes', () => ({ recordPush }))

import { addTodaysCommits } from './today'

const priya = { id: 7, login: 'priya' }
const sha = (letter: string) => letter.repeat(40)
const commit = (letter: string, message: string, over: Record<string, unknown> = {}) => ({
  sha: sha(letter),
  commit: { message, committer: { date: '2026-12-31T04:00:00Z' } },
  author: { login: 'priya' },
  ...over,
})
const push = (ref: string, after: string, over: Record<string, string> = {}) => ({
  ref: `refs/heads/${ref}`,
  after: sha(after),
  timestamp: '2026-12-31T05:00:00Z',
  activity_type: 'push',
  ...over,
})

// Midnight in India on 31 December.
const SINCE = '2026-12-30T18:30:00.000Z'
const INSTALLATIONS = '/user/installations?per_page=100'
const repos = (installation: number, page = 1) =>
  `/user/installations/${installation}/repositories?per_page=100&page=${page}`
const activity = (repo: string) => `/repos/${repo}/activity?actor=priya&time_period=day&per_page=100`
const commits = (repo: string, head: string) =>
  `/repos/${repo}/commits?sha=${sha(head)}&author=priya&since=${SINCE}&per_page=100`

let github: Record<string, unknown>
const asked = vi.fn()
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-31T12:00:00Z') })
  github = {
    [INSTALLATIONS]: { installations: [{ id: 1 }] },
    [repos(1)]: { repositories: [{ full_name: 'priya/site', pushed_at: '2026-12-31T05:00:00Z' }] },
    [activity('priya/site')]: [push('main', 'a')],
    [commits('priya/site', 'a')]: [commit('a', 'Add menu')],
  }
  asked.mockReset()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace('https://api.github.com', '')
    asked(path, init)
    return path in github ? Response.json(github[path]) : Response.json({ message: 'private words' }, { status: 403 })
  })
  recordPush.mockReset().mockResolvedValue(1)
  log.warn.mockReset()
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
const kept = () =>
  recordPush.mock.calls.map(([{ repo, commits: list }]) => [repo, list.map((c: { message: string }) => c.message)])

describe('what was pushed earlier today', () => {
  it('is kept as if GitHub had just sent it, as the person', async () => {
    expect(await addTodaysCommits('token-123', priya, 'r1')).toBe(true)
    expect(recordPush).toHaveBeenCalledExactlyOnceWith(
      {
        senderId: 7,
        senderLogin: 'priya',
        repo: 'priya/site',
        commits: [{ sha: sha('a'), author: 'priya', message: 'Add menu', at: '2026-12-31T04:00:00.000Z' }],
      },
      'r1',
    )
    for (const [, init] of asked.mock.calls) expect(init.headers.Authorization).toBe('Bearer token-123')
  })

  it('comes from every branch, each commit once, also from a branch deleted since', async () => {
    github[activity('priya/site')] = [
      push('menu', '0', { activity_type: 'branch_deletion' }),
      push('main', 'c', { activity_type: 'pr_merge' }),
      push('menu', 'b'),
      push('menu', 'a'),
      push('v1', 'd', { ref: 'refs/tags/v1' }),
      push('old', 'e', { timestamp: '2026-12-30T18:29:59Z' }),
    ]
    github[commits('priya/site', 'c')] = [
      commit('c', 'Merge pull request #1 from priya/menu'),
      commit('b', 'Fix logo'),
      commit('a', 'Add menu'),
    ]
    github[commits('priya/site', 'b')] = [commit('b', 'Fix logo'), commit('a', 'Add menu')]
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(kept()).toEqual([['priya/site', ['Fix logo', 'Add menu']]])
  })

  it('leaves out repositories without a push today and organisations that suspended the app', async () => {
    github[INSTALLATIONS] = { installations: [{ id: 1 }, { id: 2, suspended_at: '2026-12-01T00:00:00Z' }] }
    github[repos(1)] = {
      repositories: [
        { full_name: 'priya/old', pushed_at: '2026-12-30T18:29:59Z' },
        { full_name: 'priya/empty', pushed_at: null },
      ],
    }
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(asked.mock.calls.map(([path]) => path)).toEqual([INSTALLATIONS, repos(1)])
    expect(recordPush).not.toHaveBeenCalled()
  })

  it('looks through all pages of a large organisation', async () => {
    const old = { full_name: 'org/old', pushed_at: '2026-01-01T00:00:00Z' }
    github[repos(1, 2)] = github[repos(1)]
    github[repos(1)] = { repositories: Array.from({ length: 100 }, () => old) }
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(kept()).toEqual([['priya/site', ['Add menu']]])
  })

  it('still brings the rest when one repository does not answer, and says something is missing', async () => {
    github[repos(1)] = {
      repositories: [
        { full_name: 'org/secret-plan', pushed_at: '2026-12-31T06:00:00Z' },
        { full_name: 'priya/site', pushed_at: '2026-12-31T05:00:00Z' },
      ],
    }
    expect(await addTodaysCommits('token-123', priya, 'r1')).toBe(false)
    expect(kept()).toEqual([['priya/site', ['Add menu']]])
    expect(log.warn).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ requestId: 'r1', reason: '/repos/…/activity 403 no reason given' }),
      'Loading today’s commits failed',
    )
    expect(JSON.stringify(log.warn.mock.calls)).not.toMatch(/secret-plan|token-123|private words/)
  })

  it('says something is missing when it cannot be saved, or nothing could be asked', async () => {
    recordPush.mockRejectedValue(new Error('down'))
    expect(await addTodaysCommits('t', priya)).toBe(false)
    delete github[INSTALLATIONS]
    expect(await addTodaysCommits('t', priya)).toBe(false)
  })
})
