import type { CSSProperties } from 'react'
import { plural } from '../format'
import { batchStarts, batchWords, entryTitle, entryTooltip } from '../items'
import { KINDS } from '../kinds'
import type { CalendarItem } from '../types'
import { KindShape } from './KindShape'

/** The category colour of an entry, handed to .cal-entry. */
export const kindVar = (item: Pick<CalendarItem, 'kind'>) => ({ '--k': KINDS[item.kind].color }) as CSSProperties

/**
 * Batches are most of the calendar, so they are plain text behind their mark; the wash is kept for what changes
 * somebody's day (a holiday, a closure, leave, an event).
 */
export const washOf = (item: Pick<CalendarItem, 'kind'>) => (item.kind === 'batch' ? '' : 'cal-entry')

export function EntryMark({ item, size = 7 }: { item: CalendarItem; size?: number }) {
  return <KindShape kind={item.kind} size={size} filled={batchStarts(item)} />
}

/** The words of a one-line row. A long course name is cut before "starts" or "ends", never after. */
export function EntryLine({ item }: { item: CalendarItem }) {
  const batch = batchWords(item)
  if (!batch) return <span className="min-w-0 truncate">{entryTitle(item)}</span>
  return (
    <span className="flex min-w-0 gap-1">
      <span className="min-w-0 truncate">{batch.course}</span>
      <span className="shrink-0">{batch.action}</span>
      {item.count && <span className="shrink-0 text-[var(--mute)]">×{item.count}</span>}
    </span>
  )
}

/** One entry inside a day of the week view: the mark and the title, wrapping when the column is narrow. */
export function Entry({ item }: { item: CalendarItem }) {
  return (
    <li
      title={entryTooltip(item)}
      className={`${washOf(item)} flex min-w-0 items-baseline gap-1.5 rounded px-1 py-1 text-xs`}
      style={kindVar(item)}
    >
      <EntryMark item={item} />
      <span className="min-w-0 break-words">
        {entryTitle(item)}
        {item.count && <span className="text-[var(--mute)]"> · {plural(item.count, 'batch', 'batches')}</span>}
      </span>
    </li>
  )
}
