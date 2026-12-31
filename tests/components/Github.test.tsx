// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }))

import { QuickFill } from '@/modules/daily-updates/components/QuickFill'
import { parseActivity } from '@/modules/daily-updates/draft'
import type { DailyUpdate } from '@/modules/daily-updates/types'
import type { GithubDays } from '@/modules/github/lines'
import { UserSettingsView } from '@/modules/settings/components/UserSettingsView'

const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({ data: { signature: null } }))
beforeEach(() => {
  fetchMock.mockClear()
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

function Form({ github, start = '' }: { github?: GithubDays; start?: string }) {
  const [done, setDone] = useState(start)
  return (
    <>
      <QuickFill date="2026-12-31" done={done} history={[yesterday]} courses={[]} github={github} onChange={setDone} />
      <output>{done}</output>
    </>
  )
}
const text = () => document.querySelector('output')!.textContent

describe('commits in Daily updates', () => {
  const github: GithubDays = {
    '2026-12-31': [{ text: 'site: one, two', earlier: ['site: one'] }],
    '2026-12-30': [{ text: 'site: old work', earlier: [] }],
  }

  it('are added and taken out with a tap, never by themselves', async () => {
    const user = userEvent.setup()
    render(<Form github={github} />)
    expect(text()).toBe('')
    const line = screen.getByRole('button', { name: 'site: one, two' })
    await user.click(line)
    expect(text()).toBe('- site: one, two')
    expect(line).toHaveAttribute('aria-pressed', 'true')
    await user.click(line)
    expect(text()).toBe('')
  })

  it('take the place of the line picked earlier that day, and leave an edited one alone', async () => {
    const user = userEvent.setup()
    const { unmount } = render(<Form github={github} start={'- site: one\n- Called parents'} />)
    await user.click(screen.getByRole('button', { name: 'site: one, two' }))
    expect(text()).toBe('- Called parents\n- site: one, two')
    unmount()
    render(<Form github={github} start="- site: one, with the staff" />)
    await user.click(screen.getByRole('button', { name: 'site: one, two' }))
    expect(text()).toBe('- site: one, with the staff\n- site: one, two')
  })

  it('of another day are not copied by "Same as"', async () => {
    const user = userEvent.setup()
    render(<Form github={github} />)
    await user.click(screen.getByRole('button', { name: /Same as/ }))
    expect(text()).toBe('- Took Python class')
  })

  it('are not mentioned when there are none', () => {
    render(<Form />)
    expect(screen.queryByText('From GitHub')).not.toBeInTheDocument()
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
  const nav = () => screen.getByRole('navigation', { name: 'Settings sections' })

  it('is not shown where it is not set up', () => {
    render(<UserSettingsView initialProfile={profile} github={null} />)
    expect(within(nav()).queryByRole('link', { name: 'GitHub' })).not.toBeInTheDocument()
    expect(screen.queryByText('Connect GitHub')).not.toBeInTheDocument()
  })

  it('offers to connect, and shows how coming back went once', () => {
    window.history.replaceState(null, '', '/settings/user?github=cancelled')
    render(<UserSettingsView initialProfile={profile} github={{ login: null, reposUrl }} githubResult="cancelled" />)
    expect(screen.getByRole('link', { name: 'Connect GitHub' })).toHaveAttribute('href', '/api/github/connect')
    expect(screen.getByText('GitHub was not connected.')).toBeVisible()
    expect(within(nav()).getByRole('link', { name: 'GitHub' })).toHaveAttribute('aria-current', 'true')
    expect(window.location.search + window.location.hash).toBe('#github')
  })

  it('does not say "connected" to someone who only chose repositories', () => {
    render(<UserSettingsView initialProfile={profile} github={{ login: null, reposUrl }} githubResult="connected" />)
    expect(screen.queryByText(/GitHub is connected/)).not.toBeInTheDocument()
  })

  it('gets what was pushed earlier today, and points there after choosing repositories', () => {
    render(<UserSettingsView initialProfile={profile} github={{ login: 'priya', reposUrl }} githubResult="connected" />)
    expect(screen.getByRole('link', { name: 'Sync today’s commits' })).toHaveAttribute('href', '/api/github/connect')
    expect(screen.getByText(/choose “Sync today’s commits”/)).toBeVisible()
  })

  it.each([
    [4, 'Synced. 4 commits from today are in Daily updates.'],
    [1, 'Synced. 1 commit from today is in Daily updates.'],
    [0, 'Synced. There are no commits from today yet.'],
    [null, 'Synced. Today’s commits are in Daily updates.'],
  ])('says that a sync worked, with %s commits', (commitsToday, message) => {
    const github = { login: 'priya', reposUrl }
    render(
      <UserSettingsView initialProfile={profile} github={github} githubResult="today" commitsToday={commitsToday} />,
    )
    expect(screen.getByText(message)).toBeVisible()
  })

  it('does not call it synced when some commits are missing', () => {
    render(<UserSettingsView initialProfile={profile} github={{ login: 'priya', reposUrl }} githubResult="partly" />)
    expect(screen.getByRole('alert')).toHaveTextContent(/could not be synced/)
    expect(screen.queryByText(/^Synced/)).not.toBeInTheDocument()
  })

  it('disconnects after asking', async () => {
    const user = userEvent.setup()
    render(<UserSettingsView initialProfile={profile} github={{ login: 'priya', reposUrl }} />)
    expect(screen.getByText('Connected as priya')).toBeVisible()
    expect(screen.getByRole('link', { name: /Choose repositories/ })).toHaveAttribute('href', reposUrl)
    await user.click(screen.getByRole('button', { name: 'Disconnect' }))
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/github')).toBe(false)
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Disconnect' }))
    expect(fetchMock).toHaveBeenCalledWith('/api/github', expect.objectContaining({ method: 'DELETE' }))
    expect(await screen.findByRole('link', { name: 'Connect GitHub' })).toBeVisible()
  })
})
