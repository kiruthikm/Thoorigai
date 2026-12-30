// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { MfaPrompt } from '@/components/auth/MfaPrompt'
import { fetchWithMfa } from '@/lib/auth/mfa-prompt'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const change = { method: 'POST', body: '{"rate":18}' }

/** A server that wants a code entered since the page opened before it accepts a change. */
let confirmed: boolean
let refusal: string
let changes: { url: string; body: unknown }[]
let codes: string[]

beforeEach(() => {
  confirmed = false
  refusal = 'MFA_REAUTH_REQUIRED'
  changes = []
  codes = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url === '/api/auth/mfa') return json(200, { data: { factorId: 'factor-1' } })
      if (url === '/api/auth/mfa/verify') {
        const { code } = JSON.parse(String(init?.body)) as { code: string }
        codes.push(code)
        if (code !== '123456') return json(400, { error: { message: 'That code did not work.' } })
        confirmed = true
        return json(200, { data: { verified: true } })
      }
      if (!confirmed) return json(403, { error: { code: refusal, message: 'Enter your code.' } })
      changes.push({ url, body: init?.body })
      return json(200, { data: { saved: url } })
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const send = (url = '/api/gst') => {
  let request!: Promise<Response>
  act(() => {
    request = fetchWithMfa(url, change)
  })
  return request
}

describe('sign-in code prompt', () => {
  it('asks on the page, then finishes the change by itself', async () => {
    render(<MfaPrompt />)
    const request = send()
    const input = await screen.findByLabelText('6-digit code')
    await waitFor(() => expect(input).toHaveFocus())
    expect(changes).toEqual([])

    await userEvent.type(input, '123456')
    const response = await request
    expect(response.status).toBe(200)
    expect(changes).toEqual([{ url: '/api/gst', body: change.body }])
    expect(codes).toEqual(['123456'])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('asks once for changes that are saved together', async () => {
    render(<MfaPrompt />)
    const requests = [send('/api/a'), send('/api/b')]
    await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
    expect((await Promise.all(requests)).map((r) => r.status)).toEqual([200, 200])
    expect(changes.map((c) => c.url).sort()).toEqual(['/api/a', '/api/b'])
    expect(codes).toHaveLength(1)
  })

  it('stays open after a wrong code', async () => {
    render(<MfaPrompt />)
    const request = send()
    const input = await screen.findByLabelText('6-digit code')
    await userEvent.type(input, '000000')
    expect(await screen.findByRole('alert')).toHaveTextContent('That code did not work.')
    expect(input).toHaveValue('')
    await userEvent.type(input, '123456')
    expect((await request).status).toBe(200)
  })

  it.each(['button', 'Escape'])('changes nothing when it is closed with the %s', async (how) => {
    render(<MfaPrompt />)
    const request = send()
    await screen.findByLabelText('6-digit code')
    if (how === 'Escape') await userEvent.keyboard('{Escape}')
    else await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    const response = await request
    expect(response.status).toBe(403)
    expect(await response.json()).toMatchObject({ error: { code: 'MFA_CANCELLED' } })
    expect(changes).toEqual([])

    // The next change asks again.
    const second = send()
    await userEvent.type(await screen.findByLabelText('6-digit code'), '123456')
    expect((await second).status).toBe(200)
  })

  it('does not leave a change waiting when the page goes away', async () => {
    const { unmount } = render(<MfaPrompt />)
    const request = send()
    await screen.findByLabelText('6-digit code')
    unmount()
    expect((await request).status).toBe(403)
    expect(changes).toEqual([])
  })

  it('leaves other refusals to the caller', async () => {
    refusal = 'MFA_REQUIRED'
    render(<MfaPrompt />)
    const response = await send()
    expect(await response.json()).toMatchObject({ error: { code: 'MFA_REQUIRED' } })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('answers the refusal itself when no prompt is on the page', async () => {
    expect(await (await send()).json()).toMatchObject({ error: { code: 'MFA_REAUTH_REQUIRED' } })
  })
})
