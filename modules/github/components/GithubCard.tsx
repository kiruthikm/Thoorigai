'use client'

import { useState } from 'react'
import { AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import type { GithubResult, GithubSettings } from '../types'

const NOTICE: Partial<Record<GithubResult, string>> = {
  // Also where GitHub sends people after they chose repositories.
  connected:
    'GitHub is connected. What you push from now on shows up in Daily updates. For what you pushed earlier today, choose “Sync today’s commits”.',
  cancelled: 'GitHub was not connected.',
}
const PROBLEM: Partial<Record<GithubResult, string>> = {
  partly: 'Some of today’s commits could not be synced. Choose “Sync today’s commits” to try again.',
  taken: 'That GitHub account is already connected to someone else here.',
  other: 'You used a different GitHub account. To connect that one, disconnect this one first.',
  failed: 'Could not connect GitHub. Please try again.',
}

function syncedMessage(commits: number | null): string {
  if (commits === null) return 'Synced. Today’s commits are in Daily updates.'
  if (commits === 0) return 'Synced. There are no commits from today yet.'
  return `Synced. ${commits} ${commits === 1 ? 'commit from today is' : 'commits from today are'} in Daily updates.`
}

/** Connect your own GitHub account, choose what it may read, or disconnect it (User settings). */
export function GithubCard({
  github,
  result,
  commitsToday = null,
}: {
  github: GithubSettings
  result?: GithubResult
  /** How many commits of today are kept, after a sync; null when they could not be counted. */
  commitsToday?: number | null
}) {
  const [login, setLogin] = useState(github.login)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // Coming back from choosing repositories also says "connected", which is only true once an account is.
  const [notice, setNotice] = useState((result && (result !== 'connected' || github.login) && NOTICE[result]) || '')
  const [synced, setSynced] = useState(result === 'today' ? syncedMessage(commitsToday) : '')
  const [error, setError] = useState((result && PROBLEM[result]) || '')

  const disconnect = async () => {
    setConfirming(false)
    setBusy(true)
    setError('')
    setNotice('')
    setSynced('')
    try {
      const response = await fetch('/api/github', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      })
      if (!response.ok) {
        throw new Error(apiErrorMessage(await response.json().catch(() => null), 'Could not disconnect GitHub.'))
      }
      setLogin(null)
      setNotice('GitHub is disconnected.')
    } catch (problem) {
      setError(errorMessage(problem, 'Could not disconnect GitHub.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-wrap items-center justify-between gap-4 p-6 sm:p-7">
      <div className="min-w-0 flex-1 basis-72">
        <h3 className="text-sm font-bold text-[var(--ink)]">
          {login ? <span className="break-all">Connected as {login}</span> : 'Not connected'}
        </h3>
        <p className="mt-0.5 text-xs text-[var(--mute)]">
          {login
            ? 'If a repository is missing, choose it on GitHub. An organisation’s repositories need its owner to allow them once.'
            : 'You choose which repositories to include. Only commit messages are kept, for 7 days, never your code.'}
        </p>
        <div aria-live="polite">
          {synced && (
            <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-[var(--g1b)]">
              <CheckCircle2 size={15} className="shrink-0" aria-hidden="true" />
              {synced}
            </p>
          )}
          {notice && <p className="mt-2 text-xs font-semibold text-[var(--ink)]">{notice}</p>}
        </div>
        {error && (
          <p role="alert" className="mt-2 flex items-center gap-2 text-xs font-semibold text-[var(--danger)]">
            <AlertCircle size={15} className="shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}
      </div>
      {login ? (
        <div className="flex flex-wrap items-center gap-2">
          {/* The same visit to GitHub as connecting: it gives access for that moment only. */}
          <a href="/api/github/connect" className="btn-secondary min-h-11">
            Sync today’s commits
          </a>
          <a href={github.reposUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-11">
            Choose repositories <ExternalLink size={14} aria-hidden="true" />
            <span className="sr-only">(opens GitHub in a new tab)</span>
          </a>
          <button type="button" className="btn-secondary min-h-11" disabled={busy} onClick={() => setConfirming(true)}>
            {busy ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </div>
      ) : (
        // A plain link: this leaves the app for github.com, so it must not be fetched ahead like a page here.
        <a href="/api/github/connect" className="btn-primary min-h-11">
          Connect GitHub
        </a>
      )}
      <ConfirmDialog
        isOpen={confirming}
        title="Disconnect GitHub?"
        description="Your commits stop showing up in Daily updates, and the ones kept here are deleted. Updates you have posted stay as they are. To also take away access to your repositories, remove the app in your GitHub settings."
        confirmText="Disconnect"
        destructive
        onConfirm={() => void disconnect()}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  )
}
