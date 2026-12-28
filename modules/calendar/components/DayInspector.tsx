'use client'

import { useRef, type ReactNode } from 'react'
import { useDialog } from '@/lib/hooks/useDialog'

/** The drawer form of the inspector: modal, so Escape, Back and the focus behave like every other drawer. */
function Drawer({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useDialog(true, onClose, ref)
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-end sm:items-stretch">
      <div aria-hidden="true" className="absolute inset-0 bg-black/45" onClick={onClose} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label="Selected day"
        className="relative max-h-[85dvh] w-full overflow-y-auto border-t border-[var(--cal-line)] bg-[var(--cal-bg)] p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:max-h-none sm:w-80 sm:border-l sm:border-t-0"
      >
        {children}
      </div>
    </div>
  )
}

/**
 * Where the selected day's details sit: on a wide screen, flat beside the calendar behind one dividing line, growing
 * with the page; on a narrower one, over it as a drawer (a sheet from the bottom on a phone).
 */
export function DayInspector({
  overlay,
  onClose,
  children,
}: {
  overlay: boolean
  onClose: () => void
  children: ReactNode
}) {
  if (overlay) return <Drawer onClose={onClose}>{children}</Drawer>
  return (
    <aside aria-label="Selected day" className="w-[19rem] shrink-0 border-l border-[var(--cal-line)] pl-5">
      {children}
    </aside>
  )
}
