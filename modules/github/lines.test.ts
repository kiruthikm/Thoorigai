import { describe, expect, it } from 'vitest'
import { githubDays, readableMessage, type GithubCommit } from './lines'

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
    expect(line).toEqual({ text: 'admin-dashboard: one thing, two thing', earlier: ['admin-dashboard: one thing'] })
  })

  it('says a repeated message once, and names only the repository when no message says anything', () => {
    const say = (...messages: string[]) =>
      githubDays(messages.map((m, i) => commit(m, `1${i}:00`)))['2026-12-31'].map((l) => l.text)
    expect(say('Fix menu', 'fix menu', 'wip')).toEqual(['admin-dashboard: fix menu'])
    expect(say('wip', 'fix')).toEqual(['Worked on admin-dashboard'])
  })

  it('stays short on a busy day', () => {
    const many = Array.from({ length: 40 }, (_, i) => commit(`change number ${i} of the page`, `10:${10 + i}`))
    const [line] = githubDays(many)['2026-12-31']
    expect(line.text.length).toBeLessThan(240)
    expect(line.text).toMatch(/ and \d+ more$/)
  })

  it('names the owner when two repositories share a name', () => {
    const lines = githubDays([commit('a thing', '10:00', 'academy/site'), commit('b thing', '11:00', 'priya/site')])
    expect(lines['2026-12-31'].map((l) => l.text)).toEqual(['academy/site: a thing', 'priya/site: b thing'])
  })
})
