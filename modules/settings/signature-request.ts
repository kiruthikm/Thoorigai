import { apiErrorMessage } from '@/lib/api/error-message'
import { fetchWithMfa } from '@/lib/auth/mfa-prompt'
import { redirectIfMfaAsked } from '@/lib/auth/mfa-redirect'

/**
 * Sends a signature request. Asks for a fresh sign-in code on the page when the change needs one. Answers the
 * `data` of the reply, or null when the person was sent to the sign-in code page (the caller just stops). Throws an Error in words fit to show when the request failed.
 */
export async function sendSignatureRequest<T>(
  url: string,
  init: RequestInit | undefined,
  failed: string,
): Promise<{ data: T } | null> {
  const response = await fetchWithMfa(url, init)
  const body = await response.json().catch(() => null)
  if (!response.ok) {
    if (redirectIfMfaAsked(body)) return null
    const details = (body as { error?: { details?: { message?: string }[] } } | null)?.error?.details
    throw new Error(details?.[0]?.message || apiErrorMessage(body, failed))
  }
  return { data: (body as { data: T }).data }
}

/** A JSON request body. */
export const jsonRequest = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})
