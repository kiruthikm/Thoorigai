'use client'

import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react'
import { Card } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import type { GithubResult, GithubSettings } from '../types'
import { leaveFor } from './leaveFor'
import { saveSummaryChoice } from './saveSummaryChoice'

const NOTICE: Partial<Record<GithubResult, string>> = {
  requested: 'Your request was sent. An owner of the organisation has to allow its repositories.',
  cancelled: 'GitHub was not connected.',
}
const PROBLEM: Partial<Record<GithubResult, string>> = {
  partly: 'Some of today’s commits could not be loaded.',
  taken: 'That GitHub account is already connected to someone else here.',
  other: 'You used a different GitHub account. To connect that one, disconnect this one first.',
  failed: 'Could not connect GitHub. Please try again.',
}
/** Connects, and for someone who is connected loads today's commits: GitHub gives access for that visit only. */
const CONNECT_URL = '/api/github/connect'
const LINK =
  'inline-flex min-h-9 cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--mute)] underline underline-offset-4 hover:text-[var(--text)]'

function syncedMessage(commits: number | null): string {
  if (commits === null) return 'Synced. Today’s commits are in Daily updates.'
  if (commits === 0) return 'Synced. There are no commits from today yet.'
  return `Synced. ${commits} ${commits === 1 ? 'commit from today is' : 'commits from today are'} in Daily updates.`
}

/** Connect your own GitHub account, change what is read from it, or disconnect it (User settings). */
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
  const [summaries, setSummaries] = useState(github.summaries)
  const [busy, setBusy] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // GitHub sends people back here after they chose repositories, connected or not.
  const loading = result === 'connected' && github.login !== null
  const [notice, setNotice] = useState((result && NOTICE[result]) || '')
  const [synced, setSynced] = useState(result === 'today' ? syncedMessage(commitsToday) : '')
  const [error, setError] = useState((result && PROBLEM[result]) || '')

  // The new repositories may hold work from earlier today, which GitHub does not send by itself.
  useEffect(() => {
    if (loading) leaveFor(CONNECT_URL)
  }, [loading])

  const start = () => {
    setBusy(true)
    setError('')
    setNotice('')
    setSynced('')
  }

  const switchSummaries = async () => {
    start()
    const problem = await saveSummaryChoice(!summaries)
    if (problem) setError(problem)
    else {
      setSummaries(!summaries)
      setNotice(summaries ? 'Summaries are off, and the ones kept here are deleted.' : 'Summaries are on.')
    }
    setBusy(false)
  }

  const disconnect = async () => {
    setConfirming(false)
    start()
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
          {!login
            ? 'You choose which repositories to include. Only commit messages are kept, for 7 days, never your code. Google’s Gemini reads the messages to write your summary, which you can turn off.'
            : summaries
              ? 'Google’s Gemini reads your commit messages and writes the summary in Daily updates.'
              : 'Your commit messages are listed by area in Daily updates, without a summary.'}
        </p>
        <div aria-live="polite">
          {loading && <p className="mt-2 text-xs font-semibold text-[var(--ink)]">Loading today’s commits…</p>}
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
            {error === PROBLEM.partly && (
              <a href={CONNECT_URL} className="underline underline-offset-4">
                Try again
              </a>
            )}
          </p>
        )}
      </div>
      {login ? (
        <div className="flex flex-wrap items-center gap-x-5">
          <a href={github.reposUrl} target="_blank" rel="noopener noreferrer" className={LINK}>
            Choose repositories <ExternalLink size={13} aria-hidden="true" />
            <span className="sr-only">(opens GitHub in a new tab)</span>
          </a>
          <button type="button" className={LINK} disabled={busy} onClick={() => void switchSummaries()}>
            {summaries ? 'Turn off summaries' : 'Turn on summaries'}
          </button>
          <button type="button" className={LINK} disabled={busy} onClick={() => setConfirming(true)}>
            Disconnect
          </button>
        </div>
      ) : (
        // A plain link: this leaves the app for github.com, so it must not be fetched ahead like a page here.
        <a href={CONNECT_URL} className="btn-primary min-h-11">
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
