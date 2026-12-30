import { describe, expect, it } from 'vitest'
import { tidyPersonName } from './person-name'

describe('tidyPersonName', () => {
  it('turns a dot between a word and an initial into a space', () => {
    expect(tidyPersonName('JOHN SAMUEL.J')).toBe('John Samuel J')
    expect(tidyPersonName('NAVITHA.U')).toBe('Navitha U')
    expect(tidyPersonName('VIDHYA DHARANI.P')).toBe('Vidhya Dharani P')
    expect(tidyPersonName('LAKSHMI BHARATHI.P')).toBe('Lakshmi Bharathi P')
  })

  it('does the same for the thirteen names that were fixed in the database', () => {
    const before = [
      'BALA BRIDGET.R',
      'HARIHARA SUTHAN.G',
      'JAISHNAVI P.M',
      'SANTHANALAKSHMI.M',
      'VIDHYA DHARANI.P',
      'NAVITHA.U',
      'AASHNI.L',
      'JESINTHA RADEEN.S',
      'LAKSHMI BHARATHI.P',
      'JOHN SAMUEL.J',
      'AYYAMMAL.L',
      'ESAKKIAMMAL.K',
      'NAGAVARSHINI.S',
    ]
    expect(before.map(tidyPersonName)).toEqual([
      'Bala Bridget R',
      'Harihara Suthan G',
      'Jaishnavi P M',
      'Santhanalakshmi M',
      'Vidhya Dharani P',
      'Navitha U',
      'Aashni L',
      'Jesintha Radeen S',
      'Lakshmi Bharathi P',
      'John Samuel J',
      'Ayyammal L',
      'Esakkiammal K',
      'Nagavarshini S',
    ])
  })

  it('separates two initials written with a dot between them', () => {
    expect(tidyPersonName('JAISHNAVI P.M')).toBe('Jaishnavi P M')
    expect(tidyPersonName('RAJA.S.K')).toBe('Raja S K')
  })

  it('keeps a dot that closes the last initial', () => {
    expect(tidyPersonName('JOHN SAMUEL.J.')).toBe('John Samuel J.')
    expect(tidyPersonName('RAJA.S.K.')).toBe('Raja S K.')
  })

  it('works when the initial is not last', () => {
    expect(tidyPersonName('SAMUEL.J RAJ')).toBe('Samuel J Raj')
    expect(tidyPersonName('Asha.k')).toBe('Asha K')
    expect(tidyPersonName("Anna-Marie.S O'Neil")).toBe("Anna-Marie S O'Neil")
  })

  it('writes capitals and small letters normally', () => {
    expect(tidyPersonName('BALA DINISHA B')).toBe('Bala Dinisha B')
    expect(tidyPersonName('nava')).toBe('Nava')
    expect(tidyPersonName("o'neil mary-jane")).toBe("O'Neil Mary-Jane")
  })

  it('keeps initials in capitals', () => {
    expect(tidyPersonName('GODSON RV')).toBe('Godson RV')
    expect(tidyPersonName('NEMUEL PAUL NPG')).toBe('Nemuel Paul NPG')
    expect(tidyPersonName('priya pm')).toBe('Priya PM')
    expect(tidyPersonName('A.K. KUMAR')).toBe('A.K. Kumar')
    expect(tidyPersonName('K. P. RAMAN')).toBe('K. P. Raman')
    expect(tidyPersonName('S.')).toBe('S.')
  })

  it('leaves a dot before a longer word alone: it is not an initial', () => {
    expect(tidyPersonName('S.SIVA')).toBe('S.Siva')
    expect(tidyPersonName('RAJ.KUMAR')).toBe('Raj.Kumar')
    expect(tidyPersonName('DR.JOHN')).toBe('DR.John')
  })

  it('leaves mixed case and other scripts as typed, and removes extra spaces', () => {
    expect(tidyPersonName('Ronald McDonald DeSouza')).toBe('Ronald McDonald DeSouza')
    expect(tidyPersonName('  Asha   Rani ')).toBe('Asha Rani')
    expect(tidyPersonName('')).toBe('')
    expect(tidyPersonName('E2E Holder 1a2b')).toBe('E2E Holder 1a2b')
    expect(tidyPersonName('விஜய்')).toBe('விஜய்')
  })

  it('is idempotent: tidying a tidied name changes nothing', () => {
    for (const name of ['JOHN SAMUEL.J', 'JAISHNAVI P.M', 'RAJA.S.K.', 'A.K. KUMAR', 'S.SIVA', 'priya pm']) {
      const once = tidyPersonName(name)
      expect(tidyPersonName(once)).toBe(once)
    }
  })
})
