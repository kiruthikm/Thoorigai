import { describe, expect, it } from 'vitest'
import {
  githubDays,
  githubWork,
  messageArea,
  needsSummary,
  readableMessage,
  type GithubCommit,
  type GithubSummary,
} from './lines'

const commit = (
  message: string,
  time = '10:00',
  repo = 'academy/admin-dashboard',
  day = '2026-12-31',
): GithubCommit => ({
  repo,
  message,
  committedAt: `${day}T${time}:00+05:30`,
  workDate: day,
})

describe('readableMessage', () => {
  it.each([
    ['fix(invoices): print the whole page (#12)', 'print the whole page'],
    ['feat!: add refund receipt.', 'add refund receipt'],
    ['  Tidy   names  ', 'tidy names'],
    ['GST on the invoice', 'GST on the invoice'],
    ['GitHub lines', 'GitHub lines'],
    ['Fixed the login page', 'fixed the login page'],
    ['update: course list', 'update: course list'],
  ])('reads %j as %j', (message, text) => expect(readableMessage(message)).toBe(text))

  it.each(['wip', 'fix', 'Fixes', 'chore: update', 'changes', '...', '123', '', 'Initial commit'])(
    'leaves out %j, which says nothing',
    (message) => expect(readableMessage(message)).toBe(''),
  )

  it('keeps messages in other scripts', () => {
    expect(readableMessage('உள்நுழைவு பக்கம் சரி செய்யப்பட்டது')).toBe('உள்நுழைவு பக்கம் சரி செய்யப்பட்டது')
  })
})

describe('messageArea', () => {
  it.each([
    ['fix(certificates): show the category', 'certificates'],
    ['feat(daily-updates)!: add bullets', 'daily updates'],
    ['chore(deps-dev): bump jsdom', 'libraries'],
    ['FIX(Auth): ask for the code', 'sign-in'],
    ['fix(auth,ui): one button', 'sign-in and design'],
    ['fix(test,e2e): wait for focus', 'tests'],
    ['fix(constructor): order of steps', 'constructor'],
    ['ci: remove the labels', 'automatic checks'],
    ['docs: shorten the front page', 'documentation'],
    ['test(invoices): right total', 'invoices'],
    ['feat(): add menu', ''],
    ['feat: add menu', ''],
    ['Dashboard: steady live wall', ''],
    ['Tidy names (again): all', ''],
  ])('of %j is %j', (message, area) => expect(messageArea(message)).toBe(area))
})

describe('the areas in a line', () => {
  const say = (...messages: string[]) => githubDays(messages.map((m, i) => commit(m, `1${i}:00`)))['2026-12-31'][0].text

  it('hold their messages together, in the order the areas came up', () => {
    expect(
      say(
        'feat(daily-updates): show real bullet points',
        'feat(github): a written summary',
        'fix(daily-updates): no freeze on blank lines',
        'feat(certificates): save changes',
      ),
    ).toBe(
      'admin-dashboard: daily updates (show real bullet points, no freeze on blank lines), GitHub (a written summary), certificates (save changes)',
    )
  })

  it('are followed by the messages that name none', () => {
    expect(say('Tidy names', 'fix(invoice): print the page', 'Add form', 'fix(invoices): right total')).toBe(
      'admin-dashboard: invoice (print the page, right total), tidy names, add form',
    )
  })

  it('say a message once, also when two areas have it', () => {
    expect(say('fix(invoices): print', 'fix(receipts): print')).toBe('admin-dashboard: invoices (print)')
  })

  it('let a later line take the place of an earlier one', () => {
    const messages = ['fix(invoices): print', 'feat(courses): add fee', 'fix(invoices): right total']
    const [line] = githubDays(messages.map((m, i) => commit(m, `1${i}:00`)))['2026-12-31']
    expect(line.text).toBe('admin-dashboard: invoices (print, right total), courses (add fee)')
    expect(line.earlier).toEqual([
      'admin-dashboard: invoices (print)',
      'admin-dashboard: invoices (print), courses (add fee)',
    ])
  })

  it('count what has no room', () => {
    const many = Array.from({ length: 90 }, (_, i) => `fix(area-${i % 3}): change number ${i} of the page`)
    const text = githubDays(many.map((m, i) => commit(m, `1${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}`)))[
      '2026-12-31'
    ][0].text
    expect(text.length).toBeLessThan(1520)
    expect(text).toMatch(new RegExp(`\\) and ${90 - text.match(/change number/g)!.length} more$`))
  })
})

describe('githubDays', () => {
  it('makes one line per repository and day, in the order of the work', () => {
    const days = githubDays([
      commit('add contact form', '15:00', 'academy/student-site'),
      commit('add refund receipt', '12:00'),
      commit('fix: invoice print', '10:00'),
      commit('tidy names', '09:00', 'academy/admin-dashboard', '2026-12-30'),
    ])
    expect(Object.keys(days).sort()).toEqual(['2026-12-30', '2026-12-31'])
    expect(days['2026-12-31'].map((line) => line.text)).toEqual([
      'admin-dashboard: invoice print, add refund receipt',
      'student-site: add contact form',
    ])
  })

  it('knows what the line said earlier in the day', () => {
    const [line] = githubDays([commit('one thing', '10:00'), commit('two thing', '11:00'), commit('wip', '12:00')])[
      '2026-12-31'
    ]
    expect(line).toEqual({
      text: 'admin-dashboard: one thing, two thing',
      earlier: ['admin-dashboard: one thing'],
      unsummarised: true,
    })
  })

  it('says a repeated message once, and names only the repository when no message says anything', () => {
    const say = (...messages: string[]) =>
      githubDays(messages.map((m, i) => commit(m, `1${i}:00`)))['2026-12-31'].map((l) => l.text)
    expect(say('Fix menu', 'fix menu', 'wip')).toEqual(['admin-dashboard: fix menu'])
    expect(say('wip', 'fix')).toEqual(['Worked on admin-dashboard'])
  })

  const busy = (count: number) =>
    githubDays(
      Array.from({ length: count }, (_, i) =>
        commit(`change number ${i} of the page`, `1${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}`),
      ),
    )['2026-12-31'][0].text

  it('names every commit of a busy day', () => {
    const text = busy(40)
    for (let i = 0; i < 40; i++) expect(text).toContain(`change number ${i} of the page`)
    expect(text).not.toMatch(/ more$/)
  })

  it('leaves room in an update for every repository', () => {
    const commits = Array.from({ length: 320 }, (_, i) =>
      commit(
        `change number ${i} of the page`,
        `1${Math.floor(i / 60)}:${String(i % 60).padStart(2, '0')}`,
        `academy/repo-${i % 8}`,
      ),
    )
    const lines = githubDays(commits)['2026-12-31']
    expect(lines).toHaveLength(8)
    expect(lines.map((line) => line.text).join('\n- ').length).toBeLessThan(3500)
  })

  it('replaces a longer line from before another repository joined the day', () => {
    const first = Array.from({ length: 60 }, (_, i) =>
      commit(`change number ${i} of the page`, `10:${String(i).padStart(2, '0')}`),
    )
    const before = githubDays(first)['2026-12-31'][0].text
    const more = ['b', 'c'].map((name) => commit('add form', '12:00', `academy/${name}`))
    const after = githubDays([...first, ...more])['2026-12-31'][0]
    expect(after.text.length).toBeLessThan(before.length)
    expect(after.earlier).toContain(before)
  })

  it('counts the rest when an update would have no room for them', () => {
    const text = busy(100)
    expect(text.length).toBeLessThan(1520)
    const named = text.match(/change number/g)!.length
    expect(text).toMatch(new RegExp(` and ${100 - named} more$`))
  })

  it('names the owner when two repositories share a name', () => {
    const lines = githubDays([commit('a thing', '10:00', 'academy/site'), commit('b thing', '11:00', 'priya/site')])
    expect(lines['2026-12-31'].map((l) => l.text)).toEqual(['academy/site: a thing', 'priya/site: b thing'])
  })
})

describe('a written summary', () => {
  const commits = [commit('one thing', '10:00'), commit('two thing', '11:00'), commit('wip', '12:00')]
  const summary = (over: Partial<GithubSummary> = {}): GithubSummary => ({
    repo: 'academy/admin-dashboard',
    workDate: '2026-12-31',
    summary: 'Did two things',
    messages: 2,
    earlier: ['Did a thing'],
    ...over,
  })
  const line = (...summaries: GithubSummary[]) => githubDays(commits, summaries)['2026-12-31'][0]

  it('takes the place of the messages, and knows all the line has said before', () => {
    expect(line(summary())).toEqual({
      text: 'admin-dashboard: Did two things',
      earlier: ['admin-dashboard: one thing', 'admin-dashboard: one thing, two thing', 'admin-dashboard: Did a thing'],
    })
  })

  it('is left for the messages once more work was pushed, until there is a new one', () => {
    expect(line(summary({ messages: 1, earlier: [] }))).toEqual({
      text: 'admin-dashboard: one thing, two thing',
      earlier: ['admin-dashboard: one thing', 'admin-dashboard: Did two things'],
      unsummarised: true,
    })
  })

  it('is about one repository on one day', () => {
    for (const other of [summary({ repo: 'priya/admin-dashboard' }), summary({ workDate: '2026-12-30' })]) {
      expect(line(other).text).toBe('admin-dashboard: one thing, two thing')
    }
  })

  it('is not needed for messages that say nothing', () => {
    const vague = [commit('wip'), commit('fix', '11:00')]
    expect(githubWork(vague).map((work) => needsSummary(work, []))).toEqual([false])
    expect(githubDays(vague)['2026-12-31']).toEqual([{ text: 'Worked on admin-dashboard', earlier: [] }])
  })
})
