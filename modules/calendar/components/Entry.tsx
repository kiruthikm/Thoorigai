import type { CSSProperties } from 'react'
import { entryTitle, entryTooltip } from '../items'
import { KINDS } from '../kinds'
import type { CalendarItem } from '../types'
import { KindShape } from './KindShape'

/** The category colour of an entry, handed to .cal-entry. */
export const kindVar = (item: Pick<CalendarItem, 'kind'>) => ({ '--k': KINDS[item.kind].color }) as CSSProperties

/** One entry inside a day of the week view: the mark and the title, wrapping when the column is narrow. */
export function Entry({ item }: { item: CalendarItem }) {
  return (
    <li
      title={entryTooltip(item)}
      className="cal-entry flex min-w-0 items-baseline gap-1 rounded px-1 py-1 text-xs"
      style={kindVar(item)}
    >
      <KindShape kind={item.kind} size={7} />
      <span className="min-w-0 break-words">{entryTitle(item)}</span>
    </li>
  )
}
