import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactElement, ReactNode } from 'react'

const profile = { data: { full_name: 'Priya Raman', role: 'staff' }, error: null }
vi.mock('@/lib/auth/current-profile', () => ({ getCurrentProfile: async () => ({ id: 'u1', role: 'staff' }) }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => profile }) }) }),
    auth: { getUser: async () => ({ data: { user: { email: 'priya@example.com' } } }) },
  }),
}))
const github = vi.hoisted(() => ({ getGithubSettings: vi.fn(), countMyCommitsToday: vi.fn() }))
vi.mock('@/modules/github/service', () => github)
const View = vi.hoisted(() => () => null)
vi.mock('@/modules/settings/components/UserSettingsView', () => ({ UserSettingsView: View }))

import UserSettingsPage from '@/app/(dashboard)/settings/user/page'

/** What the page hands to the settings screen when it is opened with this address. */
async function shown(params: Record<string, string>) {
  const page = (await UserSettingsPage({ searchParams: Promise.resolve(params) })) as ReactElement<{
    children: ReactNode[]
  }>
  const view = page.props.children.find((child) => (child as ReactElement)?.type === View)
  return (view as ReactElement<Record<string, unknown>>).props
}

beforeEach(() => {
  github.getGithubSettings.mockReset().mockResolvedValue({ login: 'priya' })
  github.countMyCommitsToday.mockReset().mockResolvedValue(3)
})

describe('coming back from GitHub to User settings', () => {
  it.each([
    [{ github: 'connected' }, 'connected'],
    [{ github: 'connected', setup_action: 'install' }, 'connected'],
    [{ github: 'connected', setup_action: 'request' }, 'requested'],
    [{ github: 'failed', setup_action: 'request' }, 'failed'],
    [{ github: 'made-up' }, undefined],
    [{}, undefined],
  ])('with %j is shown as %s', async (params, result) => {
    expect((await shown(params as Record<string, string>)).githubResult).toBe(result)
  })

  it('counts today’s commits only after a sync', async () => {
    expect((await shown({ github: 'today' })).commitsToday).toBe(3)
    github.countMyCommitsToday.mockClear()
    expect((await shown({ github: 'connected' })).commitsToday).toBeNull()
    expect(github.countMyCommitsToday).not.toHaveBeenCalled()
  })

  it('opens the rest of the settings when GitHub cannot be read', async () => {
    github.getGithubSettings.mockRejectedValue(new Error('down'))
    expect(await shown({})).toMatchObject({ github: null, initialProfile: { fullName: 'Priya Raman' } })
  })
})
