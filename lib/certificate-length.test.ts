import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { addDaysIso } from './dates'
import { certificateLength, lengthFitsDates, lengthInWords, lengthOfDates } from './certificate-length'

const start = '2026-12-01'
const after = (days: number) => addDaysIso(start, days)

describe('a certificate length against its dates', () => {
  it.each([
    ['4-week', '2026-12-18', '2027-01-02', false],
    ['2-week', '2026-12-18', '2027-01-02', true],
    // Ends on the last class day before the weekend, or runs on a little.
    ['4-week', '2026-11-16', '2026-12-11', true],
    ['4-week', '2026-11-18', '2026-12-18', true],
    ['4-week', '2026-12-01', '2027-01-05', false],
    ['1-week', '2026-12-07', '2026-12-11', true],
    ['1-week', '2026-12-07', '2026-12-19', false],
    ['2-week', '2026-12-07', '2026-12-28', false],
    ['3-month', '2026-06-23', '2026-09-23', true],
    ['3-month', '2026-06-27', '2026-09-11', false],
    ['1-month', '2026-12-18', '2027-01-15', true],
    ['1.5-month', '2026-04-16', '2026-05-29', true],
    ['6-month', '2026-10-01', '2026-12-08', false],
    ['45-day', '2026-12-01', '2027-01-14', true],
    ['3-day', '2026-12-01', '2026-12-10', false],
    ['4 Weeks', '2026-12-18', '2027-01-02', false],
    ['4–week', '2026-12-18', '2027-01-02', false],
  ])('%s from %s to %s: %s', (label, from, to, fits) => {
    expect(lengthFitsDates(label, from, to)).toBe(fits)
  })

  it('says nothing when there is nothing to compare', () => {
    expect(lengthFitsDates('', start, after(3))).toBe(true)
    expect(lengthFitsDates('Weekend batch', start, after(3))).toBe(true)
    expect(lengthFitsDates('0-week', start, after(3))).toBe(true)
    expect(lengthFitsDates('4-week', '', after(3))).toBe(true)
    // While a date is still being typed.
    expect(lengthFitsDates('4-week', start, '0002-01-01')).toBe(true)
    expect(lengthOfDates(start, '0002-01-01', '4-week')).toBe('')
  })

  it.each([
    [0, '4-week', '1-day'],
    [2, '4-week', '3-day'],
    [4, '4-week', '1-week'],
    [15, '4-week', '2-week'],
    [40, '4-week', '6-week'],
    [15, '3-month', '2-week'],
    [45, '3-month', '1.5-month'],
    [58, '6-month', '2-month'],
    [122, '3-month', '4-month'],
    [150, '3-month', '5-month'],
  ])('%i days on a %s course are %s', (days, course, length) => {
    expect(lengthOfDates(start, after(days), course)).toBe(length)
  })

  it('always offers a length that fits the dates', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 800 }),
        fc.integer({ min: 0, max: 800 }),
        fc.constantFrom('4-week', '3-month', '2-day', ''),
        (offset, days, like) => {
          const from = after(offset)
          const to = addDaysIso(from, days)
          expect(lengthFitsDates(lengthOfDates(from, to, like), from, to)).toBe(true)
        },
      ),
      { numRuns: 2000 },
    )
  })
})

describe('the length a new certificate starts with', () => {
  const length = (courseLength: string, days: number, endSetByHand = false) =>
    certificateLength({ courseLength, startDate: start, endDate: after(days), endSetByHand })

  it('is the length of the course while the dates fit it', () => {
    expect(length('4-week', 27)).toBe('4-week')
    expect(length('4-week', 30, true)).toBe('4-week')
    expect(length('', 15, true)).toBe('')
  })

  it('is what the dates show for a shorter stay, or an end date someone set', () => {
    expect(length('4-week', 15, true)).toBe('2-week')
    expect(length('4-week', 15)).toBe('2-week')
    expect(length('4-week', 40, true)).toBe('6-week')
  })

  it('is left out when a break made the course run longer', () => {
    expect(length('4-week', 45)).toBe('')
  })
})

it('says a length in words', () => {
  expect(['2-week', '1-month', '1.5-month', ' Weekend '].map(lengthInWords)).toEqual([
    '2 weeks',
    '1 month',
    '1.5 months',
    'Weekend',
  ])
})
