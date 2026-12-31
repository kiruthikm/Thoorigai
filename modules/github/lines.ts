/** A commit as kept for the person who made it. */
export type GithubCommit = { repo: string; message: string; committedAt: string; workDate: string }

/** One repository's work on one day, as a line for "What I did". */
export type GithubLine = {
  text: string
  /** What the line said before the later commits of that day, so a newer line can take the place of an older one. */
  earlier: string[]
}

/** The GitHub lines of each day that has any, by date. */
export type GithubDays = Record<string, GithubLine[]>

const LINE_MAX = 220
const PREFIX = /^(feat|fix|chore|docs|refactor|test|style|perf|build|ci|revert)(\([^)]*\))?!?:\s*/i
/** Messages that say nothing about the work. */
const VAGUE =
  /^(wip|fix(es|ed)?|bug ?fix(es)?|updates?|updated|changes?|changed|test(s|ing)?|minor( changes?)?|commit|initial commit|first commit|save|done)$/i

/**
 * A commit message as part of a sentence: without "fix(scope):", a pull request number, a full stop or a capital to
 * start with. Names such as GST and GitHub keep theirs.
 */
export function readableMessage(message: string): string {
  const text = message
    .replace(/\s+/g, ' ')
    .trim()
    .replace(PREFIX, '')
    .replace(/\s*\(#\d+\)$/, '')
    .replace(/\.$/, '')
    .trim()
  // Letters of any script: a message in Tamil says as much as one in English.
  if (VAGUE.test(text) || !/\p{L}/u.test(text)) return ''
  return text.replace(/^\p{Lu}\p{Ll}+(?=\s|$)/u, (word) => word.toLowerCase())
}

function repoLine(repo: string, messages: string[]): string {
  if (messages.length === 0) return `Worked on ${repo}`
  let line = `${repo}: ${messages[0]}`
  for (let i = 1; i < messages.length; i++) {
    const next = `${line}, ${messages[i]}`
    if (next.length > LINE_MAX) return `${line} and ${messages.length - i} more`
    line = next
  }
  return line
}

/** One line per repository for one day's commits, in the order the repositories were first worked on. */
function linesOfDay(commits: GithubCommit[]): GithubLine[] {
  const repos = new Map<string, GithubCommit[]>()
  for (const commit of commits) repos.set(commit.repo, [...(repos.get(commit.repo) ?? []), commit])
  const shortName = (repo: string) => repo.slice(repo.indexOf('/') + 1)
  const shortNames = [...repos.keys()].map(shortName)

  return [...repos].map(([repo, own]) => {
    const short = shortName(repo)
    // Two repositories with the same name are told apart by their owner.
    const name = shortNames.filter((other) => other === short).length > 1 ? repo : short
    const messages: string[] = []
    const said = new Set<string>()
    const versions = new Set<string>()
    for (const commit of own) {
      const message = readableMessage(commit.message)
      if (message && !said.has(message.toLowerCase())) {
        said.add(message.toLowerCase())
        messages.push(message)
      }
      versions.add(repoLine(name, messages))
    }
    const text = repoLine(name, messages)
    versions.delete(text)
    return { text, earlier: [...versions] }
  })
}

export function githubDays(commits: GithubCommit[]): GithubDays {
  const days: Record<string, GithubCommit[]> = {}
  for (const commit of [...commits].sort((a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt))) {
    ;(days[commit.workDate] ??= []).push(commit)
  }
  return Object.fromEntries(Object.entries(days).map(([date, own]) => [date, linesOfDay(own)]))
}
