import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { SummaryAnswerError, writeSummaries } from './summary'

const ai = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const says = (content: string) => Response.json({ choices: [{ message: { content } }] })
const writes = (...lines: { group: number; sentence: string }[]) => says(JSON.stringify({ lines }))
const sent = () => JSON.parse(String(ai.mock.calls[0][1].body))

beforeEach(() => {
  ai.mockReset()
  vi.stubGlobal('fetch', ai)
})
afterEach(() => vi.unstubAllGlobals())

describe('asking for summaries', () => {
  it('sends the messages and nothing else, to a provider that does not train on them', async () => {
    ai.mockResolvedValue(writes({ group: 0, sentence: 'Added a menu' }))
    await writeSummaries('oidc-1', [['feat: add menu', 'fix: menu on phones']])
    expect(ai).toHaveBeenCalledOnce()
    const [url, init] = ai.mock.calls[0]
    expect(url).toBe('https://ai-gateway.vercel.sh/v1/chat/completions')
    expect(init.headers).toMatchObject({ Authorization: 'Bearer oidc-1' })
    const { messages, providerOptions } = sent()
    expect(messages.map((message: { role: string }) => message.role)).toEqual(['system', 'user'])
    expect(JSON.parse(messages[1].content)).toEqual([{ group: 0, messages: ['feat: add menu', 'fix: menu on phones'] }])
    expect(providerOptions).toEqual({ gateway: { disallowPromptTraining: true } })
  })

  it('sends the latest 60 messages of a very busy day', async () => {
    ai.mockResolvedValue(writes())
    await writeSummaries('oidc-1', [Array.from({ length: 75 }, (_, i) => `change ${i}`)])
    const [{ messages }] = JSON.parse(sent().messages[1].content)
    expect(messages).toHaveLength(60)
    expect([messages[0], messages.at(-1)]).toEqual(['change 15', 'change 74'])
  })
})

describe('the sentences', () => {
  it('belong to the group they name, and a group without one has none', async () => {
    ai.mockResolvedValue(writes({ group: 2, sentence: 'Fixed the login page' }, { group: 0, sentence: 'Added a menu' }))
    expect(await writeSummaries('oidc-1', [['a'], ['b'], ['c']])).toEqual([
      'Added a menu',
      null,
      'Fixed the login page',
    ])
  })

  it.each([
    ['- Added a menu.', 'Added a menu'],
    ['  Added\na   menu ', 'Added a menu'],
    ['', null],
    ['...', null],
    ['Added '.repeat(50), null],
  ])('are one line of ordinary text: %j becomes %j', async (sentence, line) => {
    ai.mockResolvedValue(writes({ group: 0, sentence }))
    expect(await writeSummaries('oidc-1', [['a']])).toEqual([line])
  })
})

describe('an answer that cannot be used', () => {
  it.each([
    [
      'a refusal',
      () => Response.json({ error: { type: 'insufficient_funds' } }, { status: 402 }),
      '402 insufficient_funds',
    ],
    [
      'a refusal that repeats what was sent',
      () => Response.json({ error: { type: 'Secret words', message: 'Secret words' } }, { status: 400 }),
      '400 no reason given',
    ],
    ['no JSON', () => new Response('down', { status: 502 }), '502 no reason given'],
    ['no text', () => Response.json({ choices: [] }), 'an answer without text'],
    ['ordinary words', () => says('Secret words'), 'an answer in another format'],
    ['another shape', () => says('{"lines":"Secret words"}'), 'an answer in another format'],
  ])('%s fails with a reason for the log, without the messages', async (_, answer, reason) => {
    ai.mockResolvedValue(answer())
    const failure = await writeSummaries('oidc-1', [['Secret words']]).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(SummaryAnswerError)
    expect(failure).toMatchObject({ reason })
  })
})
