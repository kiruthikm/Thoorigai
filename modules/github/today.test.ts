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
const push = (ref: string, after: string, over: Record<string, unknown> = {}) => ({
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
const everyone = (repo: string) => `/repos/${repo}/activity?time_period=day&per_page=100`
const commits = (repo: string, head: string, page = 1) =>
  `/repos/${repo}/commits?sha=${head.length === 40 ? head : sha(head)}&since=${SINCE}&per_page=100&page=${page}`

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

  it('comes from every repository', async () => {
    const names = Array.from({ length: 45 }, (_, i) => `org/repo-${i}`)
    github[repos(1)] = { repositories: names.map((name) => ({ full_name: name, pushed_at: '2026-12-31T05:00:00Z' })) }
    for (const name of names) {
      github[activity(name)] = [push('main', 'a')]
      github[commits(name, 'a')] = [commit('a', `Work in ${name}`)]
    }
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(kept().map(([repo]) => repo)).toEqual(names)
  })

  describe('with commits whose email names nobody', () => {
    const noreply = {
      commit: {
        message: 'Measure logs',
        author: { email: 'noreply@users.noreply.github.com' },
        committer: { date: '2026-12-31T04:30:00Z' },
      },
      author: { login: 'noreply' },
    }
    const by = (login: string, timestamp = '2026-12-31T05:00:00Z') => push('main', 'a', { timestamp, actor: { login } })
    beforeEach(() => {
      github[commits('priya/site', 'a')] = [
        commit('b', '', noreply),
        commit('c', 'No account', { author: null }),
        commit('d', 'By someone else', { author: { login: 'ravi' } }),
        commit('a', 'Add menu'),
      ]
    })

    it('has them when nobody else pushed there today', async () => {
      github[everyone('priya/site')] = [by('Priya'), by('dependabot[bot]'), by('ravi', '2026-12-30T18:29:59Z')]
      expect(await addTodaysCommits('t', priya)).toBe(true)
      expect(kept()).toEqual([['priya/site', ['Measure logs', 'No account', 'Add menu']]])
      expect(new Set(recordPush.mock.calls[0][0].commits.map((c: { author: string }) => c.author))).toEqual(
        new Set(['priya']),
      )
    })

    it('leaves them out when they could be someone else’s', async () => {
      github[everyone('priya/site')] = [by('priya'), by('ravi')]
      expect(await addTodaysCommits('t', priya)).toBe(true)
      expect(kept()).toEqual([['priya/site', ['Add menu']]])
    })

    it('keeps the others and says something is missing when GitHub does not say who pushed', async () => {
      expect(await addTodaysCommits('t', priya)).toBe(false)
      expect(kept()).toEqual([['priya/site', ['Add menu']]])
    })
  })

  it('comes from all of many branches', async () => {
    const heads = Array.from({ length: 25 }, (_, i) => String(i).padStart(40, '0'))
    github[activity('priya/site')] = heads.map((head, i) => push(`branch-${i}`, 'a', { after: head }))
    for (const [i, head] of heads.entries()) {
      github[commits('priya/site', head)] = [commit('a', `Work ${i}`, { sha: head })]
    }
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(kept()).toEqual([['priya/site', heads.map((_, i) => `Work ${i}`)]])
  })

  it('comes from all pages of a branch with many commits', async () => {
    const page = Array.from({ length: 100 }, (_, i) => commit('a', `Work ${i}`, { sha: String(i).padStart(40, '0') }))
    github[commits('priya/site', 'a')] = page
    github[commits('priya/site', 'a', 2)] = [commit('b', 'Work 100')]
    expect(await addTodaysCommits('t', priya)).toBe(true)
    expect(kept()[0][1]).toHaveLength(101)
  })

  it('still brings the other branches when one does not answer, and says something is missing', async () => {
    github[activity('priya/site')] = [push('gone', 'f'), push('main', 'a')]
    expect(await addTodaysCommits('t', priya)).toBe(false)
    expect(kept()).toEqual([['priya/site', ['Add menu']]])
  })

  it('says something is missing when there were more pushes today than GitHub lists at once', async () => {
    const pushes = Array.from({ length: 100 }, () => push('main', 'a'))
    github[activity('priya/site')] = pushes
    expect(await addTodaysCommits('t', priya)).toBe(false)
    expect(kept()).toEqual([['priya/site', ['Add menu']]])
    // A full list that reaches back to yesterday has all of today.
    github[activity('priya/site')] = [...pushes.slice(1), push('main', 'e', { timestamp: '2026-12-30T18:29:59Z' })]
    expect(await addTodaysCommits('t', priya)).toBe(true)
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
