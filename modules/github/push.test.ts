import { createHmac } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { isSignedByGithub, readPush } from './push'

const sha = (n: number) => n.toString(16).padStart(40, '0')
const commit = (n: number, message: string, username: string | null | undefined = 'priya') => ({
  id: sha(n),
  message,
  timestamp: '2026-12-31T23:30:00+05:30',
  author: { name: 'Priya', email: 'priya@example.test', username },
  added: ['secret-file.ts'],
})
const push = (over: Record<string, unknown> = {}) => ({
  ref: 'refs/heads/feature/x',
  repository: { full_name: 'academy/admin-dashboard' },
  sender: { id: 7, login: 'priya' },
  commits: [commit(1, 'Add page\n\nLong private explanation')],
  ...over,
})

describe('readPush', () => {
  it('keeps the first line, the author and the moment of a commit on any branch, and nothing else', () => {
    expect(readPush(push())).toEqual({
      senderId: 7,
      senderLogin: 'priya',
      repo: 'academy/admin-dashboard',
      commits: [{ sha: sha(1), author: 'priya', message: 'Add page', at: '2026-12-31T18:00:00.000Z' }],
    })
  })

  it('leaves out merges and commits without a GitHub user', () => {
    const commits = [
      commit(1, "Merge branch 'main' into feature/x"),
      commit(2, 'Merge pull request #4 from academy/x'),
      commit(3, 'Merge the two student lists'),
      commit(4, 'Unknown email', null),
    ]
    expect(readPush(push({ commits }))?.commits.map((c) => c.message)).toEqual(['Merge the two student lists'])
  })

  describe('a commit whose email names nobody', () => {
    const noreply = { name: 'Priya', email: 'noreply@users.noreply.github.com', username: 'noreply' }
    const nobody = { name: 'Priya', email: 'priya@laptop.local' }
    const authors = (commits: unknown[]) => readPush(push({ commits }))?.commits.map((c) => c.author)

    it('belongs to the person who pushes it first', () => {
      const first = { ...commit(1, 'Add page'), distinct: true }
      expect(authors([{ ...first, author: noreply }])).toEqual(['priya'])
      expect(authors([{ ...first, author: nobody }])).toEqual(['priya'])
    })

    it('belongs to nobody when it was pushed before, or someone merged it on the website', () => {
      const again = { ...commit(1, 'Add page'), distinct: false, author: noreply }
      expect(authors([again])).toBeUndefined()
      const merge = { ...commit(2, 'Merge pull request #4 from ravi/x'), distinct: true }
      const committer = { username: 'web-flow' }
      expect(
        authors([
          { ...again, distinct: true },
          { ...merge, committer },
        ]),
      ).toBeUndefined()
    })

    it('does not take a commit from someone else, nor from a private GitHub address', () => {
      const ravi = { email: '12+ravi@users.noreply.github.com', username: 'ravi' }
      expect(authors([{ ...commit(1, 'Add page'), distinct: true, author: ravi }])).toEqual(['ravi'])
    })
  })

  it('shortens a very long first line without breaking a character', () => {
    const message = readPush(push({ commits: [commit(1, '🎓'.repeat(300))] }))!.commits[0].message
    expect(message).toBe('🎓'.repeat(200))
  })

  it.each([
    ['a tag', push({ ref: 'refs/tags/v1' })],
    ['a deleted branch', push({ commits: [] })],
    ['something else', { zen: 'Keep it simple.' }],
    ['nothing', null],
    ['a commit with a wrong id', push({ commits: [{ ...commit(1, 'x'), id: 'nope' }] })],
  ])('has nothing to keep for %s', (_name, payload) => expect(readPush(payload)).toBeNull())
})

describe('isSignedByGithub', () => {
  const sign = (body: string, secret = 'shh') => `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`

  it('accepts only the right secret over the exact body', () => {
    expect(isSignedByGithub('{"a":1}', sign('{"a":1}'), 'shh')).toBe(true)
    expect(isSignedByGithub('{"a":2}', sign('{"a":1}'), 'shh')).toBe(false)
    expect(isSignedByGithub('{"a":1}', sign('{"a":1}', 'other'), 'shh')).toBe(false)
    expect(isSignedByGithub('{"a":1}', 'sha256=short', 'shh')).toBe(false)
    expect(isSignedByGithub('{"a":1}', null, 'shh')).toBe(false)
  })
})
