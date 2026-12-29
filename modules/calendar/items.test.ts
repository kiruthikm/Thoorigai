import { describe, expect, it } from 'vitest'
import { batchStarts, batchWords, buildItems, entryMeta, entryTitle, entryTooltip, groupBatches } from './items'
import type { CalendarData, CalendarEvent } from './types'

const event = (over: Partial<CalendarEvent> & { id: string }): CalendarEvent => ({
  kind: 'event',
  title: over.id,
  startDate: '2027-01-12',
  endDate: '2027-01-12',
  halfDay: false,
  closesClasses: false,
  userId: null,
  personName: null,
  note: '',
  ...over,
})

const data = (over: Partial<CalendarData> = {}): CalendarData => ({
  weeklyOff: [{ weekday: 7, weeks: null }],
  events: [],
  leave: [],
  batches: [],
  ...over,
})

describe('items from stored events', () => {
  it('names leave after the person and says what a holiday does to classes', () => {
    const items = buildItems(
      data({
        events: [
          event({
            id: 'l',
            kind: 'leave',
            userId: 'u1',
            personName: 'Priya Raman',
            startDate: '2027-01-06',
            endDate: '2027-01-07',
          }),
          event({ id: 'h', kind: 'holiday', title: 'Republic Day', closesClasses: true }),
          event({ id: 'r', kind: 'holiday', title: 'Local day', closesClasses: false }),
          event({ id: 'half', kind: 'closed', title: 'Closes at 1 pm', halfDay: true }),
        ],
      }),
    )
    const byId = Object.fromEntries(items.map((i) => [i.eventId, i]))
    expect(byId.l).toMatchObject({ title: 'Priya Raman on leave', detail: 'Leave' })
    expect(byId.h.detail).toBe('Public holiday · classes closed')
    expect(byId.r.detail).toBe('Public holiday · classes run')
    expect(byId.half.detail).toBe('Office closed · half day')
  })
})

describe('leave marked in Daily updates', () => {
  const mark = (userId: string, date: string) => ({ userId, personName: 'Meena Kumar', date })

  it('joins consecutive days into one bar, across a Sunday', () => {
    const items = buildItems(
      data({ leave: [mark('u2', '2027-01-08'), mark('u2', '2027-01-09'), mark('u2', '2027-01-11')] }),
    )
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      start: '2027-01-08',
      end: '2027-01-11',
      eventId: null,
      detail: 'Leave · marked in Daily updates',
    })
  })

  it('keeps a gap on a working day as two bars, and two people as two bars', () => {
    const items = buildItems(
      data({ leave: [mark('u2', '2027-01-12'), mark('u2', '2027-01-14'), mark('u3', '2027-01-12')] }),
    )
    expect(items).toHaveLength(3)
  })

  it('does not draw a day twice when the calendar already has that person on leave', () => {
    const items = buildItems(
      data({
        events: [
          event({
            id: 'l',
            kind: 'leave',
            userId: 'u2',
            personName: 'Meena Kumar',
            startDate: '2027-01-12',
            endDate: '2027-01-13',
          }),
        ],
        leave: [mark('u2', '2027-01-12'), mark('u2', '2027-01-13'), mark('u2', '2027-01-14')],
      }),
    )
    const daily = items.filter((i) => i.eventId === null)
    expect(daily).toHaveLength(1)
    expect(daily[0]).toMatchObject({ start: '2027-01-14', end: '2027-01-14' })
  })
})

describe('batches', () => {
  it('says which course starts or ends and how many students', () => {
    const items = buildItems(
      data({
        batches: [
          { kind: 'start', date: '2027-01-04', course: 'Python', batch: 'Batch 3', students: 8 },
          { kind: 'end', date: '2027-02-04', course: 'Gen AI', batch: null, students: 1 },
        ],
      }),
    )
    expect(items[0]).toMatchObject({
      kind: 'batch',
      title: 'Python starts',
      detail: 'Batch starts · 8 students · Batch 3',
    })
    expect(items[1]).toMatchObject({ title: 'Gen AI ends', detail: 'Batch ends · 1 student' })
  })
})

describe('the words on an entry', () => {
  const one = (over: Partial<CalendarEvent> & { id: string }) => buildItems(data({ events: [event(over)] }))[0]

  it('shows the title, and says when it is only a half day', () => {
    expect(entryTitle(one({ id: 'h', kind: 'holiday', title: 'Republic Day' }))).toBe('Republic Day')
    expect(entryTitle(one({ id: 'c', kind: 'closed', title: 'Closes at 1 pm', halfDay: true }))).toBe(
      'Half day · Closes at 1 pm',
    )
  })

  it('leaves out of the second line what the title already says', () => {
    const [starts] = buildItems(
      data({ batches: [{ kind: 'start', date: '2027-01-02', course: 'Gen-AI', batch: 'B1', students: 1 }] }),
    )
    expect(entryTitle(starts)).toBe('Gen-AI starts')
    expect(entryMeta(starts)).toBe('1 student · B1')

    const [marked] = buildItems(data({ leave: [{ userId: 'u', personName: 'Karthik S', date: '2027-01-20' }] }))
    expect(entryMeta(marked)).toBe('Marked in Daily updates')

    const leave = one({ id: 'l', kind: 'leave', userId: 'u1', personName: 'Priya Raman' })
    expect(entryMeta(leave)).toBe('')
  })

  it('puts everything in the tooltip', () => {
    const leave = one({
      id: 'l',
      kind: 'leave',
      userId: 'u1',
      personName: 'Priya Raman',
      startDate: '2027-01-12',
      endDate: '2027-01-14',
    })
    expect(entryTooltip(leave)).toBe('Priya Raman on leave · 12–14 Jan')
  })
})

describe('batches on the month and the week', () => {
  const items = buildItems(
    data({
      events: [event({ id: 'h', kind: 'holiday', startDate: '2026-12-31', endDate: '2026-12-31' })],
      batches: [
        { kind: 'end', date: '2026-12-31', course: 'Elite Course', batch: 'B1', students: 4 },
        { kind: 'end', date: '2026-12-31', course: 'Elite Course', batch: 'B2', students: 3 },
        { kind: 'end', date: '2027-01-02', course: 'Elite Course', batch: 'B3', students: 2 },
        { kind: 'start', date: '2026-12-31', course: 'Elite Course', batch: 'B4', students: 6 },
      ],
    }),
  )

  it('makes one row of the same course doing the same thing on the same day', () => {
    const rows = groupBatches(items)
    expect(rows.map((row) => [row.title, row.start, row.count])).toEqual([
      [items[0].title, '2026-12-31', undefined],
      ['Elite Course ends', '2026-12-31', 2],
      ['Elite Course ends', '2027-01-02', undefined],
      ['Elite Course starts', '2026-12-31', undefined],
    ])
    expect(entryTooltip(rows[1])).toBe('Elite Course ends · 2 batches · 4 students · B1, 3 students · B2')
    expect(items).toHaveLength(5) // the details still have every batch
  })

  it('splits the course from what happens, and tells a start from an end', () => {
    expect(batchWords(items[1])).toEqual({ course: 'Elite Course', action: 'ends' })
    expect(batchWords(items[0])).toBeNull()
    expect(items.map(batchStarts)).toEqual([false, false, false, false, true])
  })
})
