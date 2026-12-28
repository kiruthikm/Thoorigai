import type { CalendarItemKind } from './types'

/**
 * How each kind looks: a muted colour (set in calendar.css) and a little shape. Colour is never the only signal:
 * every kind has its own shape (diamond, square, circle, triangle, and a hollow ring for batches) and a word.
 */
export const SHAPES = {
  diamond: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)',
  square: 'polygon(8% 8%, 92% 8%, 92% 92%, 8% 92%)',
  circle: 'circle(50%)',
  triangle: 'polygon(50% 0, 100% 100%, 0 100%)',
} as const

export type KindStyle = {
  label: string
  /** The category colour, a CSS value. */
  color: string
  clip: string
  /** Drawn as an outline instead of filled. */
  hollow?: boolean
}

export const KINDS: Record<CalendarItemKind, KindStyle> = {
  holiday: { label: 'Public holiday', color: 'var(--cal-holiday)', clip: SHAPES.diamond },
  closed: { label: 'Office closed', color: 'var(--cal-closed)', clip: SHAPES.square },
  leave: { label: 'Leave', color: 'var(--cal-leave)', clip: SHAPES.circle },
  event: { label: 'Event', color: 'var(--cal-event)', clip: SHAPES.triangle },
  batch: { label: 'Batches', color: 'var(--cal-batch)', clip: SHAPES.circle, hollow: true },
}

/** Legend and sort order: what stops the day first, batches last. */
export const KIND_ORDER: readonly CalendarItemKind[] = ['holiday', 'closed', 'leave', 'event', 'batch']

/** Fixed-date national days that may be filled in with one tap. Dates that move every year are never listed here. */
export const FIXED_DATE_HOLIDAYS = [
  { title: "New Year's Day", month: 1, day: 1 },
  { title: 'Republic Day', month: 1, day: 26 },
  { title: 'Independence Day', month: 8, day: 15 },
  { title: 'Gandhi Jayanti', month: 10, day: 2 },
  { title: 'Christmas', month: 12, day: 25 },
] as const

/** Festivals whose date changes every year: tapping one fills the name only. */
export const MOVING_HOLIDAY_NAMES = ['Pongal', 'Deepavali'] as const
