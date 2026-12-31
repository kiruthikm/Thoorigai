'use client'

import { useId, useState } from 'react'
import { useRouter } from 'next/navigation'
import { CheckCircle2, Minus, Palmtree, Plus } from 'lucide-react'
import { formatIndiaDate } from '@/lib/dates'
import { activityDraft, activityLines, nextBullet, trimBullets } from '../draft'
import { addItems, textItems } from '../quickfill'
import type { DailyActivity, DailyUpdate, DailyUpdateStatus } from '../types'
import { PlanChips, QuickFill } from './QuickFill'
import { postJson } from './UpdateCard'
import { CARD } from './styles'
import { GlideHighlight } from '@/components/shared/GlideHighlight'
import type { GithubDays } from '@/modules/github/lines'

type Day = { date: string; label: string; update: DailyUpdate | null; activity: DailyActivity }

function initialForm(day: Day) {
  return {
    status: (day.update?.status ?? 'posted') as DailyUpdateStatus,
    // A saved update keeps its words; a new one starts from the day's app activity.
    done: day.update ? day.update.done : activityDraft(day.activity),
    nextPlan: day.update?.nextPlan ?? '',
    blockers: day.update?.blockers ?? '',
  }
}

const fieldClass =
  'mt-2.5 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3.5 py-3 text-sm text-[var(--text)] focus:border-[var(--g1)] focus:outline-none focus:ring-2 focus:ring-[var(--g4)]'

/** Write or edit your update for today or yesterday (older days are locked). */
export function MyDayEditor({
  today,
  yesterday,
  history = [],
  courses = [],
  github,
}: {
  today: Day
  yesterday: Day
  /** Your earlier updates, for "same as last time" and your usual lines. */
  history?: DailyUpdate[]
  courses?: string[]
  /** The person's commits as lines, by day. */
  github?: GithubDays
}) {
  const router = useRouter()
  // Today first; yesterday (still editable) is one tap away.
  const [which, setWhich] = useState<'today' | 'yesterday'>('today')
  const day = which === 'today' ? today : yesterday
  const [form, setForm] = useState(() => initialForm(today))
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ kind: 'error' | 'saved'; text: string } | null>(null)
  // A day marked as leave shows a short card; "Cancel leave & write update" opens the form again.
  const [writing, setWriting] = useState(false)
  // A new update starts with what the person did in the app; a saved one offers whatever has been added since.
  const written = new Set(textItems(form.done))
  const missing = day.update ? activityLines(day.activity).filter((line) => !written.has(line)) : []
  const onLeave = form.status === 'leave' && !writing
  const dayWord = which === 'today' ? 'today' : 'that day'

  const switchDay = (next: 'today' | 'yesterday') => {
    if (next === which) return
    setWhich(next)
    setForm(initialForm(next === 'today' ? today : yesterday))
    setMessage(null)
    setWriting(false)
  }

  const save = async (status: DailyUpdateStatus) => {
    setBusy(true)
    setMessage(null)
    const error = await postJson(
      '/api/daily-updates',
      {
        workDate: day.date,
        status,
        done: trimBullets(form.done),
        nextPlan: trimBullets(form.nextPlan),
        blockers: form.blockers,
      },
      'Could not save your update.',
    )
    setBusy(false)
    if (error) {
      setMessage({ kind: 'error', text: error })
      return
    }
    setForm((f) => ({ ...f, status }))
    setWriting(false)
    setMessage({ kind: 'saved', text: status === 'leave' ? 'Marked as leave.' : 'Update saved.' })
    router.refresh()
  }

  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    void save('posted')
  }

  return (
    <section aria-labelledby="my-day-heading" className={`${CARD} min-w-0`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] p-4 sm:px-5">
        <div>
          <h2 id="my-day-heading" className="text-lg font-extrabold text-[var(--text-heading)]">
            Your update
          </h2>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-[var(--mute)]">
            {formatIndiaDate(day.date, { weekday: true })}
            <StatusChip update={day.update} />
          </p>
        </div>
        <div
          role="group"
          aria-label="Day"
          className="glide glide-solid inline-flex rounded-full border border-[var(--border)] p-1"
        >
          <GlideHighlight />
          {(['today', 'yesterday'] as const).map((key) => {
            const saved = (key === 'today' ? today : yesterday).update
            return (
              <button
                key={key}
                type="button"
                aria-pressed={which === key}
                onClick={() => switchDay(key)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-xs font-bold text-[var(--mute)] hover:text-[var(--text)]"
              >
                {key === 'today' ? today.label : yesterday.label}
                {saved && <CheckCircle2 size={13} aria-hidden="true" />}
                {saved && <span className="sr-only">, posted</span>}
              </button>
            )
          })}
        </div>
      </div>

      {onLeave ? (
        <div className="p-4 pt-1">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-white text-sky-600 shadow-sm">
              <Palmtree size={22} aria-hidden="true" />
            </span>
            <div>
              <p className="text-base font-bold text-sky-900">You are on leave {dayWord}</p>
              <p className="mt-1 text-sm text-sky-800">Nothing else to post. The admins can see you are on leave.</p>
            </div>
            <button type="button" className="btn-secondary min-h-11" onClick={() => setWriting(true)}>
              Cancel leave &amp; write update
            </button>
          </div>
          {message && <Message message={message} />}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4 px-4 pt-4 sm:px-5 sm:pt-5 [&_:is(button,textarea)]:scroll-mb-24">
          <QuickFill
            key={`fill-${day.date}`}
            date={day.date}
            done={form.done}
            history={history}
            courses={courses}
            github={github}
            onChange={(done) => setForm((f) => ({ ...f, done }))}
          />

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="update-done" className="text-sm font-bold text-[var(--text-heading)]">
                What I did <span aria-hidden="true">*</span>
              </label>
              {missing.length > 0 && (
                <button
                  type="button"
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-xs font-semibold text-[var(--mute)] hover:text-[var(--text)]"
                  onClick={() => setForm((f) => ({ ...f, done: addItems(f.done, missing) }))}
                >
                  <Plus size={13} aria-hidden="true" /> Add work done in the app
                </button>
              )}
            </div>
            <textarea
              id="update-done"
              required
              value={form.done}
              onChange={(e) => setForm((f) => ({ ...f, done: e.target.value }))}
              onKeyDown={(event) => {
                const box = event.currentTarget
                const plain = event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey
                if (!plain || event.nativeEvent.isComposing || box.selectionStart !== box.value.length) return
                const next = nextBullet(box.value)
                if (!next) return
                event.preventDefault()
                setForm((f) => ({ ...f, done: next }))
              }}
              maxLength={4000}
              rows={5}
              className={fieldClass}
              placeholder="Tap the choices above, or write it here"
            />
          </div>

          <div key={`more-${day.date}`} className="border-t border-[var(--border)]">
            <Optional title="Plan for tomorrow" text={form.nextPlan}>
              <PlanChips plan={form.nextPlan} onChange={(nextPlan) => setForm((f) => ({ ...f, nextPlan }))} />
              <textarea
                aria-label="Plan for tomorrow"
                value={form.nextPlan}
                onChange={(e) => setForm((f) => ({ ...f, nextPlan: e.target.value }))}
                maxLength={2000}
                rows={3}
                className={fieldClass}
                placeholder="What you will pick up next"
              />
            </Optional>
            <Optional title="Blockers / help needed" text={form.blockers}>
              <textarea
                aria-label="Blockers / help needed"
                value={form.blockers}
                onChange={(e) => setForm((f) => ({ ...f, blockers: e.target.value }))}
                maxLength={2000}
                rows={3}
                className={fieldClass}
                placeholder="Anything a manager should know or help with"
              />
            </Optional>
          </div>

          {/* Always in sight, however long the form is. Solid, because the form passes under it. */}
          <div className="sticky bottom-0 z-10 -mx-4 rounded-b-[21px] border-t border-[var(--border)] bg-[var(--input-bg)] px-4 py-3 sm:-mx-5 sm:px-5">
            {message && <Message message={message} />}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className="btn-secondary min-h-11 max-sm:!px-4"
                  disabled={busy || day.update?.status === 'leave'}
                  onClick={() => void save('leave')}
                >
                  <Palmtree size={15} aria-hidden="true" /> On leave {dayWord}
                </button>
                {writing && (
                  <button type="button" className="btn-ghost min-h-11" onClick={() => setWriting(false)}>
                    Keep leave
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="btn-primary min-h-11 max-sm:!px-4 sm:min-w-40"
                disabled={busy || !trimBullets(form.done).trim()}
              >
                {busy ? 'Saving…' : day.update?.status === 'posted' ? 'Save changes' : 'Post update'}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  )
}

/** A part most days do not need: closed until it is opened, and saying what is in it when it is closed again. */
function Optional({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(text.trim() !== '')
  const id = useId()
  const first = textItems(text)[0]
  const Icon = open ? Minus : Plus
  return (
    <div className="border-b border-[var(--border)] last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-12 w-full cursor-pointer items-center gap-2.5 text-left text-sm font-bold text-[var(--text-heading)]"
      >
        <Icon size={15} aria-hidden="true" className="shrink-0 text-[var(--mute)]" />
        <span className="shrink-0">{title}</span>
        {!open && first && <span className="min-w-0 truncate text-[13px] font-normal text-[var(--mute)]">{first}</span>}
      </button>
      <div id={id} hidden={!open} className="pb-4">
        {children}
      </div>
    </div>
  )
}

function Message({ message }: { message: { kind: 'error' | 'saved'; text: string } }) {
  return (
    <p
      role={message.kind === 'error' ? 'alert' : 'status'}
      className="mb-3 rounded-xl border px-3 py-2 text-sm font-semibold"
    >
      {message.text}
    </p>
  )
}

function StatusChip({ update }: { update: DailyUpdate | null }) {
  const base = 'inline-flex items-center gap-1 text-xs font-semibold'
  if (!update) return <span className={`${base} text-[var(--mute)]`}>Not posted yet</span>
  if (update.status === 'leave') return <span className={`${base} text-sky-700`}>On leave</span>
  return <span className={`${base} text-emerald-700`}>Posted, still editable</span>
}
