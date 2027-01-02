import { describe, expect, it } from 'vitest'
import { replaceItems } from './quickfill'

describe('replaceItems', () => {
  const newer = [{ text: 'site: Added a menu', earlier: ['site: one', 'site: one, two'] }]

  it('puts a newer line where the older one was', () => {
    expect(replaceItems('- Took class\n- site: one, two\n- Called parents', newer)).toBe(
      '- Took class\n- site: Added a menu\n- Called parents',
    )
  })

  it('leaves a line alone once the person changed it', () => {
    const text = '- site: one, with the staff\n\n- Called parents'
    expect(replaceItems(text, newer)).toBe(text)
  })

  it('says the newer line once', () => {
    expect(replaceItems('- site: one\n- site: one, two', newer)).toBe('- site: Added a menu')
    expect(replaceItems('- site: one\n- site: Added a menu', newer)).toBe('- site: Added a menu')
  })
})
