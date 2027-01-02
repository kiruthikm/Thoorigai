// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }))
const leaveFor = vi.hoisted(() => vi.fn())
vi.mock('@/modules/github/components/leaveFor', () => ({ leaveFor }))

import { MyDayEditor } from '@/modules/daily-updates/components/MyDayEditor'
import { parseActivity } from '@/modules/daily-updates/draft'
import type { DailyUpdate } from '@/modules/daily-updates/types'
import type { GithubLine } from '@/modules/github/lines'
import type { MyGithub } from '@/modules/github/types'
import { UserSettingsView } from '@/modules/settings/components/UserSettingsView'

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => Response.json({ data: { signature: null } }))
  leaveFor.mockClear()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

const yesterday: DailyUpdate = {
  id: '1',
  userId: 'u1',
  workDate: '2026-12-30',
  status: 'posted',
  done: '- site: old work\n- Took Python class',
  nextPlan: '',
  blockers: '',
  activity: parseActivity({}),
  acknowledgedByName: null,
  acknowledgedAt: null,
  createdAt: '2026-12-30T10:00:00Z',
  updatedAt: '2026-12-30T10:00:00Z',
  replies: [],
}

const day = (date: string, label: string, update: DailyUpdate | null = null) => ({
  date,
  label,
  update,
  activity: parseActivity({}),
})
const saved = (done: string): DailyUpdate => ({ ...yesterday, id: '2', workDate: '2026-12-31', done })
const editor = (github?: MyGithub, today: DailyUpdate | null = null) => (
  <MyDayEditor
    today={day('2026-12-31', 'Today', today)}
    yesterday={day('2026-12-30', 'Yesterday', yesterday)}
    history={[yesterday]}
    github={github}
  />
)
const box = () => screen.getByLabelText(/What I did/)
const offered = (name: string) => screen.queryByRole('button', { name })
const calls = (url: string) => fetchMock.mock.calls.filter(([asked]) => asked === url)

describe('commits in Daily updates', () => {
  const github: MyGithub = {
    days: {
      '2026-12-31': [{ text: 'site: one, two', earlier: ['site: one'] }],
      '2026-12-30': [{ text: 'site: old work', earlier: [] }],
    },
    summaries: null,
  }

  it('start a new update, which is posted only by the person', () => {
    render(editor(github))
    expect(box()).toHaveValue('• site: one, two')
    expect(screen.queryByText('From GitHub')).not.toBeInTheDocument()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('are not offered again once the person took them out or changed them', async () => {
    const user = userEvent.setup()
    render(editor(github))
    await user.clear(box())
    expect(screen.queryByText('From GitHub')).not.toBeInTheDocument()
    await user.type(box(), 'site: one, with the staff')
    expect(offered('site: one, two')).not.toBeInTheDocument()
  })

  it('pushed after posting are offered, and take the place of the older line', async () => {
    const user = userEvent.setup()
    render(editor(github, saved('- site: one\n- Called parents')))
    expect(box()).toHaveValue('• site: one\n• Called parents')
    await user.click(offered('site: one, two')!)
    expect(box()).toHaveValue('• site: one, two\n• Called parents')
    expect(screen.queryByText('From GitHub')).not.toBeInTheDocument()
  })

  it('leave a line alone that the person changed', async () => {
    const user = userEvent.setup()
    render(editor(github, saved('- site: one, with the staff')))
    await user.click(offered('site: one, two')!)
    expect(box()).toHaveValue('• site: one, with the staff\n• site: one, two')
  })

  it('of another day are not copied by "Same as"', async () => {
    const user = userEvent.setup()
    render(editor(github))
    await user.click(screen.getByRole('button', { name: /Same as/ }))
    expect(box()).toHaveValue('• site: one, two\n• Took Python class')
  })

  it('are not mentioned when there are none', () => {
    render(editor())
    expect(box()).toHaveValue('')
    expect(screen.queryByText('From GitHub')).not.toBeInTheDocument()
    expect(screen.queryByText(/Gemini/)).not.toBeInTheDocument()
  })
})

describe('the summary of commits in Daily updates', () => {
  const plain = { text: 'site: one, two', earlier: ['site: one'], unsummarised: true as const }
  const written = { text: 'site: Added a menu', earlier: ['site: one', 'site: one, two'] }
  const github = (summaries: boolean | null, line: GithubLine = plain): MyGithub => ({
    days: { '2026-12-31': [line] },
    summaries,
  })
  const url = '/api/github/summary'
  const question = () => screen.queryByText(/Turn your commits into a short summary\?/)
  /** Answers the request for summaries when the test says so. */
  const later = () => {
    let answer = (_: Response) => {}
    const waiting = new Promise<Response>((resolve) => (answer = resolve))
    fetchMock.mockImplementation((asked) => (asked === url ? waiting : Promise.resolve(Response.json({ data: {} }))))
    return (response = Response.json({ data: { days: { '2026-12-31': [written] } } })) =>
      act(async () => answer(response))
  }

  it('takes the place of the messages by itself for someone who agreed', async () => {
    const answer = later()
    render(editor(github(true)))
    expect(box()).toHaveValue('• site: one, two')
    expect(screen.getByText('Summarising your commits…')).toBeVisible()
    await answer()
    expect(box()).toHaveValue('• site: Added a menu')
    expect(screen.queryByText('Summarising your commits…')).not.toBeInTheDocument()
    expect(calls(url)).toHaveLength(1)
    expect(question()).not.toBeInTheDocument()
  })

  it.each([
    ['the person said no', github(false)],
    ['it is already written', github(true, written)],
  ])('is not asked for when %s', (_, mine) => {
    render(editor(mine))
    expect(fetchMock).not.toHaveBeenCalled()
    expect(question()).not.toBeInTheDocument()
  })

  it('does not change a text that is being typed: it is offered there', async () => {
    const answer = later()
    const user = userEvent.setup()
    render(editor(github(true)))
    await user.type(box(), '{Enter}Called par')
    await answer()
    expect(box()).toHaveValue('• site: one, two\n• Called par')
    await user.click(offered('site: Added a menu')!)
    expect(box()).toHaveValue('• site: Added a menu\n• Called par')
  })

  it('does not change a posted update either', async () => {
    const answer = later()
    render(editor(github(true), saved('- site: one, two')))
    await answer()
    expect(box()).toHaveValue('• site: one, two')
    expect(offered('site: Added a menu')).toBeVisible()
  })

  it('does not bring back a line that was taken out while it was written', async () => {
    const answer = later()
    const user = userEvent.setup()
    render(editor(github(true)))
    await user.clear(box())
    await user.tab()
    await answer()
    expect(box()).toHaveValue('')
    expect(offered('site: Added a menu')).not.toBeInTheDocument()
  })

  it('leaves the messages when it could not be written, without an alarm', async () => {
    const answer = later()
    render(editor(github(true)))
    await answer(new Response('down', { status: 502 }))
    expect(box()).toHaveValue('• site: one, two')
    expect(screen.queryByText('Summarising your commits…')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(calls(url)).toHaveLength(1)
  })

  it('asks first, and sends nothing until the person says yes', async () => {
    const answer = later()
    const user = userEvent.setup()
    render(editor(github(null)))
    expect(question()).toHaveTextContent(/Google’s Gemini would read your commit messages/)
    expect(fetchMock).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Yes, summarise' }))
    expect(fetchMock.mock.calls.map(([asked, init]) => [asked, init?.method, init?.body])).toEqual([
      ['/api/github', 'PATCH', '{"summaries":true}'],
      [url, 'POST', '{}'],
    ])
    expect(question()).not.toBeInTheDocument()
    await answer()
    expect(box()).toHaveValue('• site: Added a menu')
  })

  it('takes no for an answer', async () => {
    const user = userEvent.setup()
    render(editor(github(null)))
    await user.click(screen.getByRole('button', { name: 'No thanks' }))
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
      '/api/github',
      expect.objectContaining({ method: 'PATCH', body: '{"summaries":false}' }),
    )
    expect(question()).not.toBeInTheDocument()
    expect(box()).toHaveValue('• site: one, two')
  })

  it('keeps asking when the answer could not be saved', async () => {
    fetchMock.mockResolvedValue(Response.json({ error: { message: 'Too many requests.' } }, { status: 429 }))
    const user = userEvent.setup()
    render(editor(github(null)))
    await user.click(screen.getByRole('button', { name: 'Yes, summarise' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many requests.')
    expect(question()).toBeVisible()
    expect(calls(url)).toHaveLength(0)
  })
})

describe('GitHub in user settings', () => {
  const profile = {
    id: 'u1',
    fullName: 'Priya Raman',
    role: 'staff' as const,
    createdAt: '2026-12-05T10:00:00Z',
    signInEmail: 'priya@example.com',
    contactDetails: {},
    metadata: {},
  }
  const reposUrl = 'https://github.com/apps/academy-updates/installations/new'
  const nobody = { login: null, reposUrl, summaries: null }
  const priya = { login: 'priya', reposUrl, summaries: true }
  const nav = () => screen.getByRole('navigation', { name: 'Settings sections' })

  it('is not shown where it is not set up', () => {
    render(<UserSettingsView initialProfile={profile} github={null} />)
    expect(within(nav()).queryByRole('link', { name: 'GitHub' })).not.toBeInTheDocument()
    expect(screen.queryByText('Connect GitHub')).not.toBeInTheDocument()
  })

  it('offers to connect, and shows how coming back went once', () => {
    window.history.replaceState(null, '', '/settings/user?github=cancelled')
    render(<UserSettingsView initialProfile={profile} github={nobody} githubResult="cancelled" />)
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toHaveAttribute('href', '/api/github/connect')
    expect(screen.getByText('GitHub was not connected.')).toBeVisible()
    expect(within(nav()).getByRole('link', { name: 'GitHub' })).toHaveAttribute('aria-current', 'true')
    expect(window.location.search + window.location.hash).toBe('#github')
  })

  it('does not say "connected" to someone who only chose repositories', () => {
    render(<UserSettingsView initialProfile={profile} github={nobody} githubResult="connected" />)
    expect(screen.getByText('Not connected')).toBeVisible()
    expect(leaveFor).not.toHaveBeenCalled()
  })

  it('loads what was pushed earlier today by itself after choosing repositories', () => {
    render(<UserSettingsView initialProfile={profile} github={priya} githubResult="connected" />)
    expect(screen.getByText('Loading today’s commits…')).toBeVisible()
    expect(leaveFor).toHaveBeenCalledExactlyOnceWith('/api/github/connect')
  })

  it('waits for the owner when an organisation’s repositories were asked for', () => {
    render(<UserSettingsView initialProfile={profile} github={priya} githubResult="requested" />)
    expect(screen.getByText(/An owner of the organisation has to allow/)).toBeVisible()
    expect(leaveFor).not.toHaveBeenCalled()
  })

  it.each([
    [4, 'Synced. 4 commits from today are in Daily updates.'],
    [1, 'Synced. 1 commit from today is in Daily updates.'],
    [0, 'Synced. There are no commits from today yet.'],
    [null, 'Synced. Today’s commits are in Daily updates.'],
  ])('says that a sync worked, with %s commits', (commitsToday, message) => {
    render(
      <UserSettingsView initialProfile={profile} github={priya} githubResult="today" commitsToday={commitsToday} />,
    )
    expect(screen.getByText(message)).toBeVisible()
  })

  it('does not call it synced when some commits are missing', () => {
    render(<UserSettingsView initialProfile={profile} github={priya} githubResult="partly" />)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be loaded/)
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute('href', '/api/github/connect')
    expect(screen.queryByText(/^Synced/)).not.toBeInTheDocument()
  })

  it('says before connecting who reads the messages', () => {
    render(<UserSettingsView initialProfile={profile} github={nobody} />)
    expect(screen.getByText(/Google’s Gemini reads the messages to write your summary/)).toBeVisible()
  })

  it('turns summaries off and on again', async () => {
    const user = userEvent.setup()
    render(<UserSettingsView initialProfile={profile} github={priya} />)
    await user.click(screen.getByRole('button', { name: 'Turn off summaries' }))
    expect(screen.getByText(/the ones kept here are deleted/)).toBeVisible()
    expect(screen.getByText(/listed by area in Daily updates, without a summary/)).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Turn on summaries' }))
    expect(screen.getByText('Summaries are on.')).toBeVisible()
    expect(calls('/api/github').map(([, init]) => [init?.method, init?.body])).toEqual([
      ['PATCH', '{"summaries":false}'],
      ['PATCH', '{"summaries":true}'],
    ])
  })

  it('does not say summaries are off when that could not be saved', async () => {
    const user = userEvent.setup()
    render(<UserSettingsView initialProfile={profile} github={priya} />)
    fetchMock.mockRejectedValue(new TypeError('offline'))
    await user.click(screen.getByRole('button', { name: 'Turn off summaries' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not save your choice. Please try again.')
    expect(screen.getByRole('button', { name: 'Turn off summaries' })).toBeEnabled()
  })

  it('disconnects after asking', async () => {
    const user = userEvent.setup()
    render(<UserSettingsView initialProfile={profile} github={priya} />)
    expect(screen.getByText('Connected as priya')).toBeVisible()
    expect(screen.getByRole('link', { name: /Choose repositories/ })).toHaveAttribute('href', reposUrl)
    await user.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/github')).toBe(false)
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/github', expect.objectContaining({ method: 'DELETE' }))
    expect(await screen.findByRole('link', { name: 'Connect GitHub' })).toBeVisible()
  })
})
