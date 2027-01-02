'use client'

import { useState } from 'react'
import { Check, ChevronDown, Copy } from 'lucide-react'
import { formatIndiaDate } from '@/lib/dates'
import {
  ACTIVITIES,
  SESSIONS,
  activityChoices,
  addItems,
  doneFromPlan,
  ownItems,
  previousUpdate,
  removeItems,
  replaceItems,
  textItems,
  usualItems,
  type Activity,
  type Choice,
  type Session,
} from '../quickfill'
import type { DailyUpdate } from '../types'
import type { GithubDays, GithubLine } from '@/modules/github/lines'
import { GlideHighlight } from '@/components/shared/GlideHighlight'

/** How many usual lines and activities show before "More": enough for most days without a wall of buttons. */
const USUAL_SHOWN = 3
const ACTIVITIES_SHOWN = 5

/** The first few, and any later one that is already picked, so it can always be taken out again. */
const firstOrPicked = <T,>(list: readonly T[], count: number, all: boolean, picked: (item: T) => boolean): T[] =>
  list.filter((item, index) => all || index < count || picked(item))

/** Fill "What I did" by tapping: last time's work, the plan made then, your usual lines, or a standard activity. */
export function QuickFill({
  date,
  done,
  history,
  courses,
  github = {},
  newer = [],
  onChange,
}: {
  date: string
  done: string
  history: DailyUpdate[]
  courses: string[]
  /** The person's commits as lines, by day; empty when they have not connected GitHub. */
  github?: GithubDays
  /** The day's GitHub lines that are not in the text yet. */
  newer?: GithubLine[]
  onChange: (done: string) => void
}) {
  const [session, setSession] = useState<Session>('Morning')
  const [open, setOpen] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const present = new Set(textItems(done))
  const last = previousUpdate(history, date)
  // That day's commits are not repeated by "Same as".
  const lastCommits = new Set((last ? (github[last.workDate] ?? []) : []).flatMap((l) => [l.text, ...l.earlier]))
  const lastItems = last ? ownItems(last).filter((item) => !lastCommits.has(item)) : []
  const planned = last ? textItems(last.nextPlan) : []
  const usual = usualItems(history)

  const toggle = (item: string) => onChange(present.has(item) ? removeItems(done, [item]) : addItems(done, [item]))
  const line = (choice: { done: string }) => `${session}: ${choice.done}`

  const pick = (activity: Activity, choice: Choice) => {
    const item = line(choice)
    // One call count for each part of the day: picking another replaces it.
    const others = activity.options === 'calls' ? activityChoices(activity, courses).map(line) : []
    onChange(present.has(item) ? removeItems(done, [item]) : addItems(removeItems(done, others), [item]))
  }

  const isPicked = (activity: Activity) =>
    activity.options
      ? activityChoices(activity, courses).some((choice) => present.has(line(choice)))
      : present.has(line(activity))

  const activities = firstOrPicked(ACTIVITIES, ACTIVITIES_SHOWN, all, isPicked)
  const openActivity = activities.find((a) => a.label === open)

  return (
    <div role="group" aria-label="Quick fill" className="space-y-3">
      {newer.length > 0 && (
        <Row title="From GitHub">
          {newer.map((commits) => (
            <Chip
              key={commits.text}
              long
              pressed={false}
              onClick={() => onChange(addItems(replaceItems(done, [commits]), [commits.text]))}
            >
              {commits.text}
            </Chip>
          ))}
        </Row>
      )}

      {planned.length > 0 && (
        <Row title="You planned">
          {planned.map((item) => {
            const asDone = doneFromPlan(item, session)
            return (
              <Chip key={item} pressed={present.has(asDone)} onClick={() => toggle(asDone)}>
                {item}
              </Chip>
            )
          })}
        </Row>
      )}

      {(usual.length > 0 || lastItems.length > 0) && (
        <Row title="Your usual">
          {last && lastItems.length > 0 && (
            <button
              type="button"
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border !border-[var(--g1)] px-3.5 text-xs font-bold text-[var(--text-heading)]"
              onClick={() => onChange(addItems(done, lastItems))}
            >
              <Copy size={13} aria-hidden="true" />
              Same as {formatIndiaDate(last.workDate, { weekday: true }).replace(/ \d{4}$/, '')}
            </button>
          )}
          {firstOrPicked(usual, USUAL_SHOWN, all, (item) => present.has(item)).map((item) => (
            <Chip key={item} pressed={present.has(item)} onClick={() => toggle(item)}>
              {item}
            </Chip>
          ))}
        </Row>
      )}

      <div
        role="group"
        aria-label="Part of the day"
        className="glide glide-solid inline-flex rounded-full border border-[var(--border)] bg-[var(--card)] p-1"
      >
        <GlideHighlight />
        {SESSIONS.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={session === name}
            onClick={() => setSession(name)}
            className="min-h-9 rounded-full px-3.5 text-xs font-bold cursor-pointer text-[var(--mute)] hover:text-[var(--text)]"
          >
            {name}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        {activities.map((activity) => {
          if (!activity.options) {
            const item = line(activity)
            return (
              <Chip key={activity.label} pressed={present.has(item)} onClick={() => toggle(item)}>
                {activity.label}
              </Chip>
            )
          }
          const chosen = isPicked(activity)
          const expanded = open === activity.label
          return (
            <button
              key={activity.label}
              type="button"
              aria-expanded={expanded}
              onClick={() => setOpen(expanded ? null : activity.label)}
              className={chipClass(chosen)}
            >
              {chosen && <Check size={13} aria-hidden="true" />}
              {activity.label}
              <ChevronDown size={13} aria-hidden="true" className={expanded ? 'rotate-180' : ''} />
            </button>
          )
        })}
        <MoreButton all={all} onClick={() => setAll(!all)} />
      </div>

      {openActivity && (
        <Row title={openActivity.options === 'course' ? 'Which class?' : 'How many calls?'}>
          {activityChoices(openActivity, courses).map((choice) => (
            <Chip key={choice.label} pressed={present.has(line(choice))} onClick={() => pick(openActivity, choice)}>
              {choice.label}
            </Chip>
          ))}
        </Row>
      )}
    </div>
  )
}

/** The same activities for tomorrow. */
export function PlanChips({ plan, onChange }: { plan: string; onChange: (plan: string) => void }) {
  const [all, setAll] = useState(false)
  const present = new Set(textItems(plan))
  return (
    <div role="group" aria-label="Quick plan" className="mt-2.5 flex flex-wrap gap-1.5">
      {firstOrPicked(ACTIVITIES, ACTIVITIES_SHOWN, all, (activity) => present.has(activity.plan)).map((activity) => (
        <Chip
          key={activity.label}
          pressed={present.has(activity.plan)}
          onClick={() =>
            onChange(present.has(activity.plan) ? removeItems(plan, [activity.plan]) : addItems(plan, [activity.plan]))
          }
        >
          {activity.label}
        </Chip>
      ))}
      <MoreButton all={all} onClick={() => setAll(!all)} />
    </div>
  )
}

function MoreButton({ all, onClick }: { all: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={all}
      onClick={onClick}
      className="min-h-9 cursor-pointer px-2 text-xs font-semibold text-[var(--mute)] hover:text-[var(--text)]"
    >
      {all ? 'Fewer' : 'More'}
    </button>
  )
}

const chipClass = (pressed: boolean, long = false) =>
  `inline-flex min-h-9 items-center gap-1.5 border text-left text-xs font-semibold transition-colors cursor-pointer ${
    long
      ? 'min-w-0 max-w-full rounded-2xl px-3.5 py-2 leading-relaxed [overflow-wrap:anywhere]'
      : 'rounded-full px-3.5 py-1'
  } ${
    pressed
      ? 'border-[var(--g1)] bg-[var(--g1)] text-white'
      : 'border-[var(--border)] bg-[var(--card)] text-[var(--text)] hover:border-[var(--g5)]'
  }`

function Chip({
  pressed,
  long,
  onClick,
  children,
}: {
  pressed: boolean
  /** Holds a sentence that may take more than one row; after four rows the rest shows once it is added. */
  long?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button type="button" aria-pressed={pressed} onClick={onClick} className={chipClass(pressed, long)}>
      {pressed && <Check size={13} aria-hidden="true" className="shrink-0" />}
      {long ? <span className="line-clamp-4">{children}</span> : children}
    </button>
  )
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-bold text-[var(--mute)]">{title}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  )
}
