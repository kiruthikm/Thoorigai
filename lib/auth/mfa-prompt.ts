import { apiErrorMessage } from '@/lib/api/error-message'

/**
 * Browser side of "enter your code again before a high-risk change". `fetchWithMfa` sends a request; if the server
 * wants a fresh authenticator code, it asks for one on the same page (components/auth/MfaPrompt.tsx) and then sends
 * the request again, so nothing typed or opened is lost.
 */

/** Asks for a code. Resolves true once one was accepted, false when the person closed the prompt. */
type AskForCode = () => Promise<boolean>

let askForCode: AskForCode | null = null
/** The question on screen, shared by every request waiting for it. */
let asking: Promise<boolean> | null = null
let confirmedAt = 0

export function registerMfaPrompt(ask: AskForCode): () => void {
  askForCode = ask
  return () => {
    if (askForCode === ask) askForCode = null
  }
}

async function wantsFreshCode(response: Response): Promise<boolean> {
  if (response.status !== 403) return false
  const body = await response
    .clone()
    .json()
    .catch(() => null)
  return (body as { error?: { code?: string } } | null)?.error?.code === 'MFA_REAUTH_REQUIRED'
}

/**
 * `fetch` for high-risk changes. The server refuses before it changes anything, so sending the request again is safe.
 * Any other answer comes back untouched, including one the caller should pass to `redirectIfMfaAsked`.
 */
export async function fetchWithMfa(url: string, init?: RequestInit): Promise<Response> {
  const sentAt = Date.now()
  const response = await fetch(url, init)
  if (!askForCode || !(await wantsFreshCode(response))) return response

  // Several changes saved together share one question, even if one answer arrives after the code was accepted.
  if (sentAt > confirmedAt) {
    asking ??= askForCode().finally(() => {
      asking = null
    })
    if (!(await asking)) {
      return Response.json(
        { error: { code: 'MFA_CANCELLED', message: 'Nothing was changed. This needs your sign-in code.' } },
        { status: 403 },
      )
    }
    confirmedAt = Date.now()
  }
  return fetch(url, init)
}

const CODE_PROBLEM = 'That code did not work. Try again.'

/** Checks a code with the server; throws an Error in words fit to show when it is refused. */
export async function verifySignInCode(factorId: string, code: string): Promise<void> {
  const response = await fetch('/api/auth/mfa/verify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ factorId, code }),
  })
  if (response.ok) return
  throw new Error(apiErrorMessage(await response.json().catch(() => null), CODE_PROBLEM))
}

/** The digits of what was typed, pasted or auto-filled. */
export const signInCodeDigits = (value: string) => value.replace(/\D/g, '').slice(0, 6)
