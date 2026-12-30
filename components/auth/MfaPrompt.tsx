'use client'

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { ShieldCheck } from 'lucide-react'
import { ModalFrame } from '@/components/shared/ModalFrame'
import { PillButton } from '@/components/ui/PillButton'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import { mfaPageUrl } from '@/lib/auth/mfa-redirect'
import { registerMfaPrompt, signInCodeDigits, verifySignInCode } from '@/lib/auth/mfa-prompt'
import { useDialog } from '@/lib/hooks/useDialog'

const START_PROBLEM = 'Could not load the sign-in check. Close this and try again.'

/** Asks for the authenticator code on top of the current page when `fetchWithMfa` needs a fresh one. */
export function MfaPrompt() {
  const [answer, setAnswer] = useState<((confirmed: boolean) => void) | null>(null)

  useEffect(() => {
    let settle: ((confirmed: boolean) => void) | null = null
    const unregister = registerMfaPrompt(
      () =>
        new Promise<boolean>((resolve) => {
          settle = resolve
          setAnswer(() => (confirmed: boolean) => {
            setAnswer(null)
            resolve(confirmed)
          })
        }),
    )
    return () => {
      unregister()
      // Leaving the dashboard with the question open counts as closing it, so nothing waits forever.
      settle?.(false)
    }
  }, [])

  return answer ? <CodeDialog onAnswer={answer} /> : null
}

function CodeDialog({ onAnswer }: { onAnswer: (confirmed: boolean) => void }) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // One check at a time: the code sends itself on the sixth digit, and Enter or the button can also fire.
  const checking = useRef(false)

  const cancel = useCallback(() => {
    if (!checking.current) onAnswer(false)
  }, [onAnswer])
  useDialog(true, cancel, dialogRef)

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
    let live = true
    void (async () => {
      const response = await fetch('/api/auth/mfa')
      const body = await response.json().catch(() => null)
      if (!live) return
      if (!response.ok) throw new Error(apiErrorMessage(body, START_PROBLEM))
      const found = (body as { data?: { factorId?: string | null } } | null)?.data?.factorId
      // No authenticator app yet: setting one up needs the full page and its QR code.
      if (found) setFactorId(found)
      else window.location.assign(mfaPageUrl())
    })().catch((problem) => {
      if (live) setError(errorMessage(problem, START_PROBLEM))
    })
    return () => {
      live = false
    }
  }, [])

  const verify = useCallback(
    async (value: string) => {
      if (!factorId || checking.current) return
      checking.current = true
      setError('')
      setLoading(true)
      try {
        await verifySignInCode(factorId, value)
        onAnswer(true)
      } catch (problem) {
        checking.current = false
        setError(errorMessage(problem, START_PROBLEM))
        setCode('')
        setLoading(false)
        inputRef.current?.focus()
      }
    },
    [factorId, onAnswer],
  )

  // Sends itself on the sixth digit, also when the digits were in before the page knew which app to check.
  useEffect(() => {
    if (code.length === 6) void verify(code)
  }, [code, verify])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    // React bubbles events through the component tree; keep this one away from any form around the prompt.
    event.stopPropagation()
    if (code.length === 6) void verify(code)
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      ariaLabel="Enter your sign-in code"
      title="Enter your sign-in code"
      icon={<ShieldCheck size={18} />}
      onClose={cancel}
      closeDisabled={loading}
      maxWidth="max-w-sm"
      zIndex="z-[80]"
      solid
    >
      <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
        <p id="mfa-prompt-help" className="text-xs leading-relaxed text-[var(--mute)]">
          This needs a new code from your authenticator app. It goes ahead as soon as the code is accepted.
        </p>
        <div>
          <label htmlFor="mfa-prompt-code" className="mb-1.5 block text-xs font-bold text-[var(--ink)]">
            6-digit code
          </label>
          <input
            ref={inputRef}
            id="mfa-prompt-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            aria-describedby="mfa-prompt-help"
            required
            value={code}
            readOnly={loading}
            onChange={(event) => setCode(signInCodeDigits(event.target.value))}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--panel)] px-4 py-3 text-center font-mono text-xl tracking-[0.4em] text-[var(--ink)]"
          />
        </div>
        {error && (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2.5">
          <PillButton type="button" variant="secondary" size="sm" onClick={cancel} disabled={loading}>
            Cancel
          </PillButton>
          <PillButton type="submit" size="sm" disabled={loading || !factorId || code.length !== 6} aria-busy={loading}>
            {loading ? 'Checking...' : 'Continue'}
          </PillButton>
        </div>
      </form>
    </ModalFrame>
  )
}
