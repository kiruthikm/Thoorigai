import { batchEndDate, daysBetween } from '@/lib/batch-schedule'
import { isIsoDate } from '@/lib/dates'

type LengthUnit = 'day' | 'week' | 'month'

/** "4-week", "3 months" or "1.5-month" as a certificate words it; null for anything else, which is left as typed. */
function readLength(label: string | null | undefined): { amount: number; unit: LengthUnit } | null {
  const match = /^\s*(\d+(?:\.\d+)?)[\s\u2010-\u2013-]*(day|week|month)s?\b/i.exec(label ?? '')
  if (!match || !(Number(match[1]) > 0)) return null
  return { amount: Number(match[1]), unit: match[2].toLowerCase() as LengthUnit }
}

const usableDates = (startDate: string, endDate: string) =>
  isIsoDate(startDate) && isIsoDate(endDate) && startDate <= endDate

/** How many days longer (or, below zero, shorter) the dates run than the length says; null when it cannot be told. */
function daysOver(label: string, startDate: string, endDate: string): number | null {
  const length = readLength(label)
  if (!length || !usableDates(startDate, endDate)) return null
  const run = daysBetween(startDate, endDate)
  // Days are counted with the first and the last one in; weeks and months as the course end date is worked out.
  if (length.unit === 'day') return run - (length.amount - 1)
  const end = batchEndDate(startDate, `${length.amount} ${length.unit}s`)
  return end ? run - daysBetween(startDate, end) : null
}

/**
 * False when the dates on a certificate contradict its length, such as "4-week" from 18 December to 2 January. A few
 * days either way are normal: a course ends on its last class day before a weekend or holiday, or runs on a little to
 * make up for one. True as well when there is nothing to compare.
 */
export function lengthFitsDates(label: string, startDate: string, endDate: string): boolean {
  const over = daysOver(label, startDate, endDate)
  if (over === null) return true
  const length = readLength(label)!
  const days = length.amount * { day: 1, week: 7, month: 30 }[length.unit]
  const some = days * 0.1
  if (length.unit === 'day') return Math.abs(over) <= Math.max(1, some)
  return over < 0 ? -over <= Math.max(days < 21 ? 4 : 5, some) : over <= Math.max(days < 28 ? 4 : 6, some)
}

/** The length the dates show, worded like `like`: in months for a course counted in months, otherwise in weeks. */
export function lengthOfDates(startDate: string, endDate: string, like: string): string {
  if (!usableDates(startDate, endDate)) return ''
  const days = daysBetween(startDate, endDate) + 1
  if (days < 4) return `${days}-day`
  if (readLength(like)?.unit === 'month') {
    const months = `${Math.round((days / 30.44) * 2) / 2}-month`
    if (days > 26 && Math.abs(daysOver(months, startDate, endDate)!) <= 4) return months
  }
  return `${Math.max(1, Math.round(days / 7))}-week`
}

/**
 * The length a new certificate starts with: the course's own while the dates fit it. Otherwise what the dates show, or
 * nothing when a break or a holiday made the course run longer, because the student did not do more than the course.
 */
export function certificateLength({
  courseLength,
  startDate,
  endDate,
  endSetByHand,
}: {
  courseLength: string
  startDate: string
  endDate: string
  endSetByHand: boolean
}): string {
  if (lengthFitsDates(courseLength, startDate, endDate)) return courseLength
  const ranLonger = (daysOver(courseLength, startDate, endDate) ?? 0) > 0
  return ranLonger && !endSetByHand ? '' : lengthOfDates(startDate, endDate, courseLength)
}

/** "2-week" said as "2 weeks"; anything else as it is. */
export function lengthInWords(label: string): string {
  const length = readLength(label)
  return length ? `${length.amount} ${length.unit}${length.amount === 1 ? '' : 's'}` : label.trim()
}
