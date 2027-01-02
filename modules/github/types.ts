import type { GithubDays } from './lines'

/** What Daily updates shows a person about their own GitHub. */
export type MyGithub = {
  days: GithubDays
  /** Whether their commit messages may be sent to the AI service that writes the summary; null until they are asked. */
  summaries: boolean | null
}
export const NO_GITHUB: MyGithub = { days: {}, summaries: null }

/** What the person's own settings show about GitHub. */
export type GithubSettings = {
  /** Their GitHub username, or null when they have not connected. */
  login: string | null
  /** Where they choose which repositories the app may read. */
  reposUrl: string
  summaries: boolean | null
}

/** How coming back from GitHub went, as said in the address of the settings page. */
export const GITHUB_RESULTS = [
  'connected',
  'requested',
  'today',
  'partly',
  'cancelled',
  'taken',
  'other',
  'failed',
] as const
export type GithubResult = (typeof GITHUB_RESULTS)[number]
