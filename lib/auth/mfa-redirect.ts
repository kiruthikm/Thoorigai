/** The sign-in code page, set to come back to `returnTo` (the current page when omitted). */
export function mfaPageUrl(returnTo?: string): string {
  const next = returnTo ?? `${window.location.pathname}${window.location.search}`
  return `/mfa?next=${encodeURIComponent(next)}`
}

/**
 * Browser side: if an API answer asks for an authenticator code, go and enter it, then come back.
 * Returns true when it is leaving the page. High-risk changes use `fetchWithMfa` first, which asks on the page
 * itself; this is for a session that has not entered a code at all.
 */
export function redirectIfMfaAsked(body: unknown, returnTo?: string): boolean {
  const code = (body as { error?: { code?: string } } | null)?.error?.code
  if (code !== 'MFA_REQUIRED' && code !== 'MFA_REAUTH_REQUIRED') return false
  window.location.assign(mfaPageUrl(returnTo))
  return true
}
