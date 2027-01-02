import { apiErrorMessage } from '@/lib/api/error-message'

/** Saves the person's yes or no to summaries; returns what to tell them when it did not work. */
export async function saveSummaryChoice(summaries: boolean): Promise<string | null> {
  const fallback = 'Could not save your choice. Please try again.'
  try {
    const response = await fetch('/api/github', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summaries }),
    })
    return response.ok ? null : apiErrorMessage(await response.json().catch(() => null), fallback)
  } catch {
    return fallback
  }
}
