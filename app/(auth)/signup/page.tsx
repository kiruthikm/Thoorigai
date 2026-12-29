'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { AuthShell } from '@/components/auth/AuthShell'
import { Clock, CheckCircle2, AlertCircle, Eye, EyeOff, Check, User, Mail, Lock } from 'lucide-react'

const labelClass = 'block text-[11px] sm:text-xs font-bold uppercase tracking-wider text-slate-800 mb-1'
const inputClass =
  'w-full rounded-xl border border-slate-300 bg-slate-50/60 py-2.5 text-sm text-slate-900 placeholder:text-slate-500 transition-all focus:border-emerald-600 focus:bg-white focus:outline-none focus:ring-4 focus:ring-emerald-500/10 shadow-xs'
const inputIcon = 'absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-500'

const roleNames = { admin: 'Administrator', moderator: 'Moderator', staff: 'Staff' } as const

/** One line of the password rules: grey until it is met. */
function Rule({ met, children }: { met: boolean; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 ${met ? 'text-emerald-800' : 'text-slate-600'}`}>
      <Check size={12} strokeWidth={3} className={met ? '' : 'opacity-30'} aria-hidden="true" />
      {children}
    </span>
  )
}

export default function SignupPage() {
  const [activeTab, setActiveTab] = useState<'request' | 'otp'>('request')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [passcode, setPasscode] = useState('')
  const [isFromUrl, setIsFromUrl] = useState(false)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [submittedStatus, setSubmittedStatus] = useState<'pending' | 'active' | null>(null)
  const [registeredRole, setRegisteredRole] = useState<'staff' | 'moderator' | 'admin' | null>(null)
  const [verifiedCode, setVerifiedCode] = useState<{
    valid: boolean
    role?: 'staff' | 'moderator' | 'admin'
    emailRestricted?: boolean
    error?: string
  } | null>(null)
  const [verifyingCode, setVerifyingCode] = useState(false)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search)
      const codeParam = params.get('code')
      const tabParam = params.get('tab')

      if (codeParam) {
        setPasscode(codeParam.toUpperCase().trim())
        setActiveTab('otp')
        setIsFromUrl(true)
      } else if (tabParam === 'otp') {
        setActiveTab('otp')
      }
    }
  }, [])

  // Live invite code verification
  useEffect(() => {
    const trimmed = passcode.trim()
    if (!trimmed || trimmed.length < 3) {
      setVerifiedCode(null)
      setVerifyingCode(false)
      return
    }

    // An answer about a code that has since been edited is dropped.
    let stale = false
    setVerifyingCode(true)
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/verify-invite?code=${encodeURIComponent(trimmed)}`)
        const data = await res.json().catch(() => null)
        if (data && !stale) {
          const errorMessage =
            typeof data.error === 'string'
              ? data.error
              : typeof data.error === 'object' && data.error !== null
                ? data.error.message || 'Invalid code.'
                : undefined

          setVerifiedCode({
            valid: Boolean(data.valid),
            role: data.role,
            emailRestricted: Boolean(data.emailRestricted),
            error: errorMessage,
          })
        }
      } catch {
        // Ignore network check failure silently
      } finally {
        if (!stale) setVerifyingCode(false)
      }
    }, 400)

    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [passcode])

  // Password rule checks
  const hasMinLength = password.length >= 8
  const hasLetter = /[A-Za-z]/.test(password)
  const hasNumber = /[0-9]/.test(password)
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword

  // Opened from an invite link whose code is good (or still being checked): there is nothing to choose or type.
  const invited = activeTab === 'otp' && isFromUrl && (verifyingCode || verifiedCode?.valid === true)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!hasMinLength) {
      setError('Password must be at least 8 characters long.')
      return
    }

    if (!hasLetter) {
      setError('Password must contain at least one letter (a-z).')
      return
    }

    if (!hasNumber) {
      setError('Password must contain at least one number (0-9).')
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    if (activeTab === 'otp' && !passcode.trim()) {
      setError('Enter your invite code.')
      return
    }

    setLoading(true)

    try {
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim().toLowerCase(),
          password,
          passcode: activeTab === 'otp' && passcode.trim() ? passcode.trim() : undefined,
        }),
      })

      const result = await response.json().catch(() => null)

      if (!response.ok) {
        const message =
          typeof result?.error === 'string'
            ? result.error
            : typeof result?.error === 'object' && result?.error !== null
              ? result.error.message
              : 'Unable to complete registration. Please try again.'
        throw new Error(message || 'Unable to complete registration. Please try again.')
      }

      const role = result?.data?.role
      const activeRole = role === 'admin' || role === 'moderator' || role === 'staff' ? role : null
      setRegisteredRole(activeRole)
      setSubmittedStatus(activeRole ? 'active' : 'pending')
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to complete registration. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  // 1. Waiting for an admin
  if (submittedStatus === 'pending') {
    return (
      <AuthShell>
        <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mb-5">
          <Clock size={28} aria-hidden="true" />
        </div>
        <h1 id="approval-title" className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
          Request sent
        </h1>
        <p className="text-sm text-slate-700 mb-6 leading-relaxed">
          Thank you, {fullName}. Once an admin approves your request, you can sign in with{' '}
          <strong className="text-slate-900 font-semibold break-all">{email}</strong>.
        </p>
        <Link
          href="/login"
          className="w-full inline-flex items-center justify-center py-3 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors"
        >
          Back to sign in
        </Link>
      </AuthShell>
    )
  }

  // 2. The invite code was accepted
  if (submittedStatus === 'active') {
    return (
      <AuthShell>
        <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mb-5">
          <CheckCircle2 size={28} aria-hidden="true" />
        </div>
        <h1 id="approved-title" className="text-2xl font-extrabold text-slate-900 tracking-tight mb-2">
          Your account is ready
        </h1>
        <p className="text-sm text-slate-700 mb-6 leading-relaxed">
          {registeredRole && <>Your role is {roleNames[registeredRole]}. </>}
          Sign in with <strong className="text-slate-900 font-semibold break-all">{email}</strong>.
        </p>
        <Link
          href="/login"
          className="w-full inline-flex items-center justify-center py-3 px-6 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold transition-colors"
        >
          Sign in
        </Link>
      </AuthShell>
    )
  }

  // 3. The form
  const tabs = [
    { key: 'request', label: 'Ask for access' },
    { key: 'otp', label: 'I have a code' },
  ] as const

  return (
    <AuthShell wide>
      <div className="mb-4 text-center">
        <h1
          id="signup-title"
          className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 leading-tight"
        >
          Create your account
        </h1>
        {activeTab === 'request' && (
          <p className="mt-1 text-xs text-slate-600">An admin has to approve it before you can sign in.</p>
        )}
      </div>

      {!invited && (
        <div className="p-1 rounded-xl bg-slate-100/90 border border-slate-200/90 flex gap-1 mb-4" role="tablist">
          {tabs.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              onClick={() => setActiveTab(key)}
              className={`flex-1 whitespace-nowrap py-2 px-2 rounded-lg text-xs font-bold transition-colors border cursor-pointer ${
                activeTab === key
                  ? 'bg-white text-emerald-800 shadow-xs border-slate-200/60'
                  : 'border-transparent text-slate-600 hover:text-slate-900 hover:bg-white/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form method="post" onSubmit={handleSubmit} className="space-y-3.5" aria-labelledby="signup-title">
        {invited && (
          <div
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900"
          >
            <span className="inline-flex items-center gap-2">
              {verifiedCode?.valid && !verifyingCode ? (
                <>
                  <Check size={15} className="shrink-0" aria-hidden="true" />
                  {verifiedCode.role ? `${roleNames[verifiedCode.role]} invite` : 'Invite'}
                </>
              ) : (
                'Checking your invite...'
              )}
            </span>
            <span className="font-mono tracking-wider">{passcode}</span>
          </div>
        )}

        {activeTab === 'otp' && !invited && (
          <div>
            <label htmlFor="passcode" className={labelClass}>
              Invite code
            </label>
            <input
              id="passcode"
              name="passcode"
              type="text"
              required
              autoComplete="off"
              placeholder="e.g. STAFF-8392-WP4K"
              value={passcode}
              onChange={(e) => setPasscode(e.target.value.toUpperCase())}
              aria-describedby="passcode-status"
              className={`${inputClass} px-3.5 font-mono uppercase tracking-wider`}
            />
            <div id="passcode-status" aria-live="polite" className="text-xs font-semibold">
              {verifyingCode ? (
                <span className="mt-1.5 block text-slate-600">Checking the code...</span>
              ) : verifiedCode?.valid ? (
                <span className="mt-1.5 flex items-center gap-1.5 text-emerald-800">
                  <Check size={14} className="shrink-0" aria-hidden="true" />
                  {verifiedCode.role ? `${roleNames[verifiedCode.role]} invite` : 'Code accepted'}
                </span>
              ) : verifiedCode ? (
                <span className="mt-1.5 flex items-center gap-1.5 text-rose-800">
                  <AlertCircle size={14} className="shrink-0" aria-hidden="true" />
                  {verifiedCode.error ?? 'Invalid code.'}
                </span>
              ) : null}
            </div>
          </div>
        )}

        <div className="grid gap-3.5 sm:grid-cols-2">
          <div>
            <label htmlFor="fullName" className={labelClass}>
              Full name
            </label>
            <div className="relative">
              <div className={inputIcon}>
                <User size={15} aria-hidden="true" />
              </div>
              <input
                id="fullName"
                name="fullName"
                type="text"
                required
                placeholder="e.g. Aadhithiyan K"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                className={`${inputClass} pl-9 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="email" className={labelClass}>
              Email address
            </label>
            <div className="relative">
              <div className={inputIcon}>
                <Mail size={15} aria-hidden="true" />
              </div>
              <input
                id="email"
                name="email"
                type="email"
                required
                placeholder="name@thoorigai.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                className={`${inputClass} pl-9 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="password" className={labelClass}>
              Password
            </label>
            <div className="relative">
              <div className={inputIcon}>
                <Lock size={15} aria-hidden="true" />
              </div>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="At least 8 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                className={`${inputClass} pl-9 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="confirmPassword" className={labelClass}>
              Confirm password
            </label>
            <div className="relative">
              <div className={inputIcon}>
                <Lock size={15} aria-hidden="true" />
              </div>
              <input
                id="confirmPassword"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                required
                minLength={8}
                placeholder="Type it again"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                className={`${inputClass} pl-9 pr-11`}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="absolute inset-y-0 right-0 w-11 flex items-center justify-center text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? <EyeOff size={15} aria-hidden="true" /> : <Eye size={15} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>

        {password.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold">
            <Rule met={hasMinLength}>8+ characters</Rule>
            <Rule met={hasLetter}>1 letter</Rule>
            <Rule met={hasNumber}>1 number</Rule>
            <Rule met={passwordsMatch}>Passwords match</Rule>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900"
          >
            <AlertCircle size={16} className="text-rose-700 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          aria-busy={loading}
          className="w-full rounded-xl py-3 px-6 text-sm font-bold text-white bg-[#1f7d52] hover:bg-[#17603f] transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer flex items-center justify-center gap-2"
        >
          {loading && (
            <span
              className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent"
              aria-hidden="true"
            />
          )}
          {activeTab === 'otp'
            ? loading
              ? 'Creating your account...'
              : 'Create account'
            : loading
              ? 'Sending your request...'
              : 'Send request'}
        </button>
      </form>

      <p className="mt-4 pt-3.5 border-t border-slate-200/80 text-center text-xs text-slate-700">
        Already have an account?{' '}
        <Link href="/login" className="font-bold text-emerald-800 hover:text-emerald-950 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  )
}
