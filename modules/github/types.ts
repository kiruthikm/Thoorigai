/** What the person's own settings show about GitHub. */
export type GithubSettings = {
  /** Their GitHub username, or null when they have not connected. */
  login: string | null
  /** Where they choose which repositories the app may read. */
  reposUrl: string
}

/** How coming back from GitHub went, as said in the address of the settings page. */
export const GITHUB_RESULTS = ['connected', 'today', 'partly', 'cancelled', 'taken', 'other', 'failed'] as const
export type GithubResult = (typeof GITHUB_RESULTS)[number]
