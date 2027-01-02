/** A commit as kept for the person who made it. */
export type GithubCommit = { repo: string; message: string; committedAt: string; workDate: string }

/** A written sentence about one repository's work on one day (modules/github/summary.ts). */
export type GithubSummary = {
  repo: string
  workDate: string
  summary: string
  /** How many different messages it was written from. */
  messages: number
  /** What it said before. */
  earlier: string[]
}

/** One repository's work on one day, as a line for "What I did". */
export type GithubLine = {
  text: string
  /** Everything else the line has said that day, so a newer line can take the place of an older one. */
  earlier: string[]
  /** There are messages that no written summary covers yet. */
  unsummarised?: true
}

/** The GitHub lines of each day that has any, by date. */
export type GithubDays = Record<string, GithubLine[]>

/** One repository's commits on one day. */
export type GithubWork = {
  repo: string
  workDate: string
  /** The repository as the person knows it. */
  name: string
  /** The different messages that say something, as they were written. */
  messages: string[]
  /** The messages by area, as one line, after each commit; the last one has them all. */
  plain: string[]
}

// An update holds 4,000 characters. Every message of a full day has room; past it the rest is counted.
const LINE_MAX = 1500
/** For the lines of all repositories together. */
const DAY_MAX = 3200
const PREFIX = /^(feat|fix|chore|docs|refactor|test|style|perf|build|ci|revert)(?:\(([^)]*)\))?!?:\s*/i
/** What developers call an area, in words a manager knows. */
const AREAS = new Map([
  ['a11y', 'accessibility'],
  ['auth', 'sign-in'],
  ['ci', 'automatic checks'],
  ['db', 'database'],
  ['deps', 'libraries'],
  ['deps dev', 'libraries'],
  ['docs', 'documentation'],
  ['e2e', 'tests'],
  ['github', 'GitHub'],
  ['test', 'tests'],
  ['ui', 'design'],
])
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

/** The part of the app a message names, as in "fix(daily-updates): ..." or "docs: ...", or an empty text. */
export function messageArea(message: string): string {
  const [, type = '', named = ''] = PREFIX.exec(message.trim()) ?? []
  const scope = named.trim() || (/^(ci|docs|test)$/i.test(type) ? type : '')
  const areas = scope.split(/[,/]/).map((part) => part.replace(/[-_\s]+/g, ' ').trim())
  return [...new Set(areas.filter(Boolean).map((area) => AREAS.get(area.toLowerCase()) ?? area))].join(' and ')
}

type Work = { area: string; text: string }

/** "certificates (one thing, another thing), sign-in (a thing)", and then what names no area. */
function byArea(work: Work[]): string {
  const areas = new Map<string, { name: string; texts: string[] }>()
  for (const { area, text } of work) {
    // "invoice" and "invoices" are the same area.
    const key = area.toLowerCase().replace(/s$/, '')
    const group = areas.get(key) ?? { name: area, texts: [] }
    group.texts.push(text)
    areas.set(key, group)
  }
  const unnamed = areas.get('')?.texts ?? []
  areas.delete('')
  return [...[...areas.values()].map(({ name, texts }) => `${name} (${texts.join(', ')})`), ...unnamed].join(', ')
}

function repoLine(repo: string, work: Work[], max: number): string {
  if (work.length === 0) return `Worked on ${repo}`
  const lineOf = (count: number) => `${repo}: ${byArea(work.slice(0, count))}`
  for (let count = 2; count <= work.length; count++) {
    if (lineOf(count).length > max) return `${lineOf(count - 1)} and ${work.length - count + 1} more`
  }
  return lineOf(work.length)
}

/** One day's commits by repository, in the order the repositories were first worked on. */
function workOfDay(workDate: string, commits: GithubCommit[]): GithubWork[] {
  const repos = new Map<string, GithubCommit[]>()
  for (const commit of commits) repos.set(commit.repo, [...(repos.get(commit.repo) ?? []), commit])
  const shortName = (repo: string) => repo.slice(repo.indexOf('/') + 1)
  const shortNames = [...repos.keys()].map(shortName)
  // Earlier in the day there were fewer repositories, and so more room for each.
  const room = shortNames.map((_, i) => Math.min(LINE_MAX, Math.floor(DAY_MAX / (i + 1))))

  return [...repos].map(([repo, own]) => {
    const short = shortName(repo)
    // Two repositories with the same name are told apart by their owner.
    const name = shortNames.filter((other) => other === short).length > 1 ? repo : short
    const readable: Work[] = []
    const messages: string[] = []
    const said = new Set<string>()
    const plain = new Set<string>()
    for (const commit of own) {
      const message = readableMessage(commit.message)
      if (message && !said.has(message.toLowerCase())) {
        said.add(message.toLowerCase())
        readable.push({ area: messageArea(commit.message), text: message })
        messages.push(commit.message)
      }
      for (const max of room) plain.add(repoLine(name, readable, max))
    }
    return { repo, workDate, name, messages, plain: [...plain] }
  })
}

export function githubWork(commits: GithubCommit[]): GithubWork[] {
  const days: Record<string, GithubCommit[]> = {}
  for (const commit of [...commits].sort((a, b) => Date.parse(a.committedAt) - Date.parse(b.committedAt))) {
    ;(days[commit.workDate] ??= []).push(commit)
  }
  return Object.entries(days).flatMap(([date, own]) => workOfDay(date, own))
}

const summaryOf = (work: GithubWork, summaries: GithubSummary[]) =>
  summaries.find((summary) => summary.repo === work.repo && summary.workDate === work.workDate)

/** Whether commits arrived that the written summary does not know about, or none was written. */
export const needsSummary = (work: GithubWork, summaries: GithubSummary[]) =>
  work.messages.length > 0 && summaryOf(work, summaries)?.messages !== work.messages.length

/** One line per repository and day: the written summary where it covers all of the work, otherwise the messages by area. */
export function githubDays(commits: GithubCommit[], summaries: GithubSummary[] = []): GithubDays {
  const days: GithubDays = {}
  for (const work of githubWork(commits)) {
    const summary = summaryOf(work, summaries)
    const unsummarised = needsSummary(work, summaries)
    const written = summary ? [...summary.earlier, summary.summary].map((text) => `${work.name}: ${text}`) : []
    const text = (!unsummarised && written.at(-1)) || work.plain[work.plain.length - 1]
    const earlier = [...new Set([...work.plain, ...written])].filter((other) => other !== text)
    ;(days[work.workDate] ??= []).push({ text, earlier, ...(unsummarised && { unsummarised }) })
  }
  return days
}
