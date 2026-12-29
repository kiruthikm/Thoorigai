// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn(), push: vi.fn() }) }))

import { UserSettingsView } from '@/modules/settings/components/UserSettingsView'

// The Signature card asks for the person's own signature (and an admin's list asks for the team's) when it opens.
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json({ data: url === '/api/admin/signatures' ? { signatures: [] } : { signature: null } }),
    ),
  )
})
afterEach(() => {
  cleanup()
  window.history.replaceState(null, '', '/')
  vi.unstubAllGlobals()
})

const profile = {
  id: 'u1',
  fullName: 'Priya Raman',
  role: 'moderator' as const,
  createdAt: '2026-12-05T10:00:00Z',
  signInEmail: 'priya@example.com',
  contactDetails: {},
  metadata: {},
}

const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))

describe('UserSettingsView', () => {
  it('has a tab for every section and shows one section at a time', () => {
    render(<UserSettingsView initialProfile={profile} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Account', 'Contact', 'Work details', 'Signature', 'Security'])
    for (const tab of tabs) {
      fireEvent.click(tab)
      expect(tab).toHaveAttribute('aria-selected', 'true')
      expect(screen.getAllByRole('tabpanel')).toHaveLength(1)
      expect(screen.getByRole('tabpanel')).toHaveAttribute('id', tab.getAttribute('aria-controls'))
    }
  })

  it('opens the tab named in the address, and moves between tabs with the arrow keys', () => {
    window.history.replaceState(null, '', '/settings/user#signature')
    render(<UserSettingsView initialProfile={profile} />)
    const signature = screen.getByRole('tab', { name: 'Signature' })
    expect(signature).toHaveAttribute('aria-selected', 'true')
    fireEvent.keyDown(signature, { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Security' })).toHaveFocus()
    expect(window.location.hash).toBe('#security')
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Security' }), { key: 'ArrowRight' })
    expect(screen.getByRole('tab', { name: 'Account' })).toHaveAttribute('aria-selected', 'true')
  })

  it('shows the sign-in email in the Account tab, and says how the role changes', () => {
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.getByText('Sign-in email').parentElement).toHaveTextContent('priya@example.com')
    expect(screen.getByText(/is set by an admin/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage roles' })).toHaveAttribute('href', '/settings/users')
  })

  it('offers Save only while something is unsaved, on every tab, and saves the joined name', async () => {
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Kumar M' } })
    openTab('Security')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(screen.getByText('Your settings were saved.')).toBeInTheDocument())
    const call = vi.mocked(fetch).mock.calls.find(([url]) => url === '/api/user/settings')
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      fullName: 'Priya Kumar M',
      metadata: { lastName: 'Kumar M' },
    })
  })

  it('opens the tab with the problem when a save is refused', () => {
    render(<UserSettingsView initialProfile={profile} />)
    openTab('Contact')
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '12' } })
    openTab('Signature')
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByRole('tab', { name: 'Contact' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Enter a phone number with 7 to 15 digits.')).toBeInTheDocument()
  })

  it('does not show the stored data as JSON', () => {
    render(<UserSettingsView initialProfile={profile} />)
    openTab('Work details')
    expect(screen.queryByRole('button', { name: /stored data/i })).not.toBeInTheDocument()
  })

  it('has no Appearance section: the theme panel is opened from the top bar', () => {
    const { container } = render(<UserSettingsView initialProfile={profile} />)
    expect(container.querySelector('#appearance')).toBeNull()
    expect(screen.queryByRole('button', { name: /open theme settings/i })).not.toBeInTheDocument()
  })

  it('shows everyone only their own signature, with a way in to the team signatures for an admin alone', () => {
    const { unmount } = render(<UserSettingsView initialProfile={profile} />)
    openTab('Signature')
    expect(screen.getByRole('heading', { name: 'Signature' })).toBeInTheDocument()
    expect(screen.getByText('Your signature')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'open Signatures' })).not.toBeInTheDocument()
    unmount()
    render(<UserSettingsView initialProfile={{ ...profile, role: 'admin' }} />)
    openTab('Signature')
    expect(screen.getByText('Your signature')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'open Signatures' })).toHaveAttribute('href', '/settings/signatures')
    // Approving and the signatures kept by name moved to Settings > Signatures; nothing about the team is fetched here.
    expect(screen.queryByText('Team signatures')).not.toBeInTheDocument()
    expect(screen.queryByText('Signatures by name')).not.toBeInTheDocument()
    const asked = vi.mocked(fetch).mock.calls.map(([url]) => String(url))
    expect(asked).not.toContain('/api/admin/signatures')
    expect(asked).not.toContain('/api/admin/signatories')
  })

  it('groups the password and sessions cards under one Security heading', () => {
    render(<UserSettingsView initialProfile={profile} />)
    openTab('Security')
    expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out everywhere' })).toBeInTheDocument()
  })
})
