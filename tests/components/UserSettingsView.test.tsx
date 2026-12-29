// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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

describe('UserSettingsView', () => {
  it('is one page: every section is there, with a link to each that lights up when clicked', () => {
    const { container } = render(<UserSettingsView initialProfile={profile} />)
    const links = within(screen.getByRole('navigation', { name: 'Settings sections' })).getAllByRole('link')
    expect(links.map((link) => link.textContent)).toEqual([
      'Account',
      'Contact',
      'Work details',
      'Signature',
      'Security',
    ])
    for (const link of links) {
      expect(container.querySelector(link.getAttribute('href')!)).toBeVisible()
      fireEvent.click(link)
      expect(links.filter((item) => item.hasAttribute('aria-current'))).toEqual([link])
      expect(window.location.hash).toBe(link.getAttribute('href'))
    }
  })

  it('starts at the section named in the address', () => {
    window.history.replaceState(null, '', '/settings/user#signature')
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.getByRole('link', { name: 'Signature' })).toHaveAttribute('aria-current', 'true')
  })

  it('shows the sign-in email in the Account section, and says how the role changes', () => {
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.getByText('Sign-in email').parentElement).toHaveTextContent('priya@example.com')
    expect(screen.getByText(/is set by an admin/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Manage roles' })).toHaveAttribute('href', '/settings/users')
  })

  it('offers Save only while something is unsaved, and saves the joined name', async () => {
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Kumar M' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(screen.getByText('Your settings were saved.')).toBeInTheDocument())
    const call = vi.mocked(fetch).mock.calls.find(([url]) => url === '/api/user/settings')
    expect(JSON.parse(String(call?.[1]?.body))).toMatchObject({
      fullName: 'Priya Kumar M',
      metadata: { lastName: 'Kumar M' },
    })
  })

  it('goes to the field with the problem when a save is refused', () => {
    render(<UserSettingsView initialProfile={profile} />)
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '12' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.getByLabelText('Phone number')).toHaveFocus()
    expect(screen.getByText('Enter a phone number with 7 to 15 digits.')).toBeInTheDocument()
  })

  it('does not show the stored data as JSON', () => {
    render(<UserSettingsView initialProfile={profile} />)
    expect(screen.queryByRole('button', { name: /stored data/i })).not.toBeInTheDocument()
  })

  it('has no Appearance section: the theme panel is opened from the top bar', () => {
    const { container } = render(<UserSettingsView initialProfile={profile} />)
    expect(container.querySelector('#appearance')).toBeNull()
    expect(screen.queryByRole('button', { name: /open theme settings/i })).not.toBeInTheDocument()
  })

  it('shows everyone only their own signature, with a way in to the team signatures for an admin alone', () => {
    const { unmount } = render(<UserSettingsView initialProfile={profile} />)
    expect(screen.getByRole('heading', { name: 'Signature' })).toBeInTheDocument()
    expect(screen.getByText('Your signature')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'open Signatures' })).not.toBeInTheDocument()
    unmount()
    render(<UserSettingsView initialProfile={{ ...profile, role: 'admin' }} />)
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
    expect(screen.getByRole('heading', { name: 'Security' })).toBeInTheDocument()
    expect(screen.getByRole('form', { name: 'Change password' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign out everywhere' })).toBeInTheDocument()
  })
})
