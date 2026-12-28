import { KINDS } from '../kinds'
import type { CalendarItemKind } from '../types'

/** The little shape that marks a kind (diamond, square, circle, triangle, ring). Colour is never the only signal. */
export function KindShape({
  kind,
  size = 8,
  className = '',
}: {
  kind: CalendarItemKind
  size?: number
  className?: string
}) {
  const style = KINDS[kind]
  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${className}`}
      style={
        style.hollow
          ? { width: size, height: size, borderRadius: '50%', border: `2px solid ${style.color}` }
          : { width: size, height: size, background: style.color, clipPath: style.clip }
      }
    />
  )
}
