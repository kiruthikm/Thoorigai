'use client'

import { useId, useState } from 'react'
import { AlertTriangle, ChevronDown, MessageSquare } from 'lucide-react'
import { formatIndiaDate } from '@/lib/dates'
import { HISTORY_LIMIT } from '../days'
import { ownItems, textItems } from '../quickfill'
import type { DailyUpdate } from '../types'
import { UpdateCard } from './UpdateCard'
import { CARD } from './styles'

/** How many updates show at first, and how many more each press of "Show earlier" adds. */
const FIRST = 8
const MORE = 10

/** One day on one line; opening it shows the whole update and its replies. */
function HistoryRow({ update, startOpen }: { update: DailyUpdate; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen)
  const id = useId()
  const onLeave = update.status === 'leave'
  // The app's own lines are much the same every day, so the person's words come first.
  const summary = onLeave ? 'On leave' : (ownItems(update)[0] ?? textItems(update.done)[0] ?? '')
  const replies = update.replies.length

  return (
    <li className="border-t border-[var(--border)]">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen(!open)}
          className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-4 py-2 text-left hover:bg-[var(--hover-bg)] sm:px-5"
        >
          <span className="w-[5.5rem] shrink-0 text-[13px] font-bold text-[var(--text-heading)]">
            {formatIndiaDate(update.workDate, { weekday: true }).replace(/ \d{4}$/, '')}
          </span>
          <span className={`min-w-0 flex-1 truncate text-[13px] ${onLeave ? 'text-sky-700' : 'text-[var(--mute)]'}`}>
            {open && !onLeave ? '' : summary}
          </span>
          {!onLeave && update.blockers && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-700">
              <AlertTriangle size={13} aria-hidden="true" /> Blocker
            </span>
          )}
          {replies > 0 && (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--text)]">
              <MessageSquare size={13} aria-hidden="true" /> {replies}
              <span className="sr-only">{replies === 1 ? 'reply' : 'replies'}</span>
            </span>
          )}
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={`shrink-0 text-[var(--mute)] ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>
      <div id={id} hidden={!open}>
        {open && <UpdateCard update={update} compact bare showDate={false} />}
      </div>
    </li>
  )
}

/**
 * Your own posted updates, newest first, a line each. The page is the only thing that scrolls. The latest one starts
 * open when somebody has replied to it. Only the latest few show at first; "Show earlier" adds more.
 */
export function MyHistory({
  updates,
  limit = HISTORY_LIMIT,
}: {
  updates: DailyUpdate[]
  /** The most the page loaded, so that showing that many means there may be older ones it did not load. */
  limit?: number
}) {
  const [shown, setShown] = useState(FIRST)
  const visible = updates.slice(0, shown)
  const hidden = updates.length - visible.length
  // The page loads no more than this many, so when it is all showing there may be older ones it did not load.
  const atLimit = hidden === 0 && updates.length >= limit

  return (
    <section aria-labelledby="history-heading" className={`${CARD} min-w-0 overflow-hidden`}>
      <h2 id="history-heading" className="px-4 py-3.5 text-base font-bold text-[var(--text-heading)] sm:px-5">
        Your history
        {updates.length > 0 && (
          <span className="ml-2 text-xs font-medium text-[var(--mute)]">
            {updates.length} {updates.length === 1 ? 'update' : 'updates'}
          </span>
        )}
      </h2>
      {updates.length === 0 ? (
        <div className="border-t border-[var(--border)] px-4 py-5 text-sm text-[var(--mute)] sm:px-5">
          Your posted updates, and any replies, will appear here.
        </div>
      ) : (
        <ul aria-label="Your history">
          {visible.map((u, index) => (
            <HistoryRow key={u.id} update={u} startOpen={index === 0 && u.replies.length > 0} />
          ))}
        </ul>
      )}
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setShown((count) => count + MORE)}
          className="min-h-11 w-full cursor-pointer border-t border-[var(--border)] px-4 text-xs font-bold text-[var(--text-heading)] hover:bg-[var(--hover-bg)]"
        >
          Show earlier updates ({hidden} more)
        </button>
      )}
      {atLimit && (
        <div className="border-t border-[var(--border)] px-4 py-3 text-center text-xs text-[var(--mute)]">
          These are your latest {limit} updates.
        </div>
      )}
    </section>
  )
}
