// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/brand', () => ({ brand: { logoPath: '/logo.png', shortName: 'ThoorigAI' } }))

import SignupPage from '@/app/(auth)/signup/page'

/** Answers the code check with `check`, and the sign-up itself with `role`. */
function serve(check: object, role: string | null = null) {
  const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
    url.includes('verify-invite') ? Response.json(check) : Response.json({ data: { role } }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

async function fillIn() {
  await userEvent.type(screen.getByLabelText('Full name'), 'Test Person')
  await userEvent.type(screen.getByLabelText('Email address'), 'test@example.test')
  await userEvent.type(screen.getByLabelText('Password'), 'abcd1234')
  await userEvent.type(screen.getByLabelText('Confirm password'), 'abcd1234')
}

describe('Sign-up page', () => {
  beforeEach(() => window.history.replaceState(null, '', '/signup'))
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('gives someone with a good invite link only the form, and sends their code', async () => {
    window.history.replaceState(null, '', '/signup?code=staff-0000-test')
    const fetchMock = serve({ valid: true, role: 'staff' }, 'staff')
    render(<SignupPage />)
    expect(await screen.findByText('Staff invite')).toBeInTheDocument()
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Invite code')).not.toBeInTheDocument()

    await fillIn()
    await userEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect(await screen.findByRole('heading', { name: 'Your account is ready' })).toBeInTheDocument()
    const sent = fetchMock.mock.calls.find(([url]) => url === '/api/auth/signup')
    expect(JSON.parse(String(sent?.[1]?.body))).toMatchObject({ passcode: 'STAFF-0000-TEST' })
  })

  it('shows why an invite link does not work, and lets them ask for access instead', async () => {
    window.history.replaceState(null, '', '/signup?code=STAFF-0000-OLD')
    serve({ valid: false, error: 'This invite code has expired.' })
    render(<SignupPage />)
    expect(await screen.findByText('This invite code has expired.')).toBeInTheDocument()
    expect(screen.getByLabelText('Invite code')).toHaveValue('STAFF-0000-OLD')
    await userEvent.click(screen.getByRole('tab', { name: 'Ask for access' }))
    expect(screen.getByRole('button', { name: 'Send request' })).toBeInTheDocument()
  })

  it('sends a request without a code, and says an admin has to approve it', async () => {
    const fetchMock = serve({})
    render(<SignupPage />)
    await fillIn()
    await userEvent.click(screen.getByRole('button', { name: 'Send request' }))
    expect(await screen.findByRole('heading', { name: 'Request sent' })).toBeInTheDocument()
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).not.toHaveProperty('passcode')
  })
})
