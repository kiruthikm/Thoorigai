import { useEffect, useEffectEvent, useState } from 'react'
import type { GithubDays } from '../lines'
import type { MyGithub } from '../types'

/** The lines with their summaries written, or null when that did not work: the plain lines do then. */
async function askForSummaries(signal: AbortSignal): Promise<GithubDays | null> {
  try {
    const response = await fetch('/api/github/summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal,
    })
    if (!response.ok) return null
    const answer = (await response.json()) as { data?: { days?: GithubDays } }
    return answer.data?.days ?? null
  } catch {
    return null
  }
}

/**
 * The person's GitHub lines by day. Has the missing summaries written by itself for people who agreed, and calls
 * `onNewer` when they are there.
 */
export function useGithubLines(github: MyGithub, dates: string[], onNewer: (days: GithubDays) => void) {
  const [allowed, setAllowed] = useState(github.summaries)
  // Belongs to the lines it was asked for: after a refresh the page brings its own.
  const [answer, setAnswer] = useState<{ to: GithubDays; days: GithubDays } | null>(null)
  const answered = answer?.to === github.days
  const days = answered ? answer.days : github.days
  const incomplete = (date: string) => (days[date] ?? []).some((line) => line.unsummarised)
  const writing = allowed === true && !answered && dates.some(incomplete)
  const arrived = useEffectEvent(onNewer)

  useEffect(() => {
    if (!writing) return
    const visit = new AbortController()
    void askForSummaries(visit.signal).then((written) => {
      if (visit.signal.aborted) return
      setAnswer({ to: github.days, days: written ?? github.days })
      if (written) arrived(written)
    })
    return () => visit.abort()
  }, [writing, github.days])

  return { days, writing, incomplete, allowed, setAllowed }
}
