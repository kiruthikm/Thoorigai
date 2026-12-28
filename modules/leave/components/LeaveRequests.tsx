'use client'

import { useId, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import '@/modules/calendar/calendar.css'
import { addDaysIso } from '@/lib/dates'
import { apiErrorMessage } from '@/lib/api/error-message'
import { shortDay } from '@/modules/calendar/format'
import type { LeaveDecision, LeaveRequest, LeaveStatus } from '../types'

// Nothing for a waiting one: the heading above it says so.
const STATUS: Record<LeaveStatus, string> = {
  pending: '',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
}

const FIELD =
  'mt-1 min-h-9 w-full rounded-xl border border-[var(--cal-line)] bg-[var(--input-bg)] px-2.5 py-1.5 text-[13px] text-[var(--text)] placeholder:text-[var(--mute)]'

/** "12 Jan 2027" or "12 Jan – 14 Jan 2027". */
function datesOf({ startDate, endDate }: Pick<LeaveRequest, 'startDate' | 'endDate'>): string {
  const last = `${shortDay(endDate)} ${endDate.slice(0, 4)}`
  if (startDate === endDate) return last
  const year = startDate.slice(0, 4) === endDate.slice(0, 4) ? '' : ` ${startDate.slice(0, 4)}`
  return `${shortDay(startDate)}${year} – ${last}`
}

/** Resolves to a message to show when it failed, null when it worked. */
async function send(method: 'POST' | 'PATCH' | 'DELETE', body?: unknown, query = ''): Promise<string | null> {
  const fallback = 'Could not save that. Please try again.'
  try {
    const res = await fetch(`/api/leave${query}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    return res.ok ? null : apiErrorMessage(await res.json().catch(() => null), fallback)
  } catch {
    return fallback
  }
}

function AskForm({ today, onDone, onCancel }: { today: string; onDone: () => void; onCancel: () => void }) {
  const ids = useId()
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    const failure = await send('POST', { startDate: from, endDate: to || null, reason })
    setBusy(false)
    if (failure) setError(failure)
    else onDone()
  }

  return (
    <form onSubmit={submit} aria-label="Request leave" className="cal-card grid gap-3 p-5 sm:grid-cols-2">
      <label htmlFor={`${ids}-from`} className="text-[13px] font-medium">
        First day
        <input
          id={`${ids}-from`}
          type="date"
          required
          value={from}
          min={addDaysIso(today, -30)}
          max={addDaysIso(today, 366)}
          onChange={(event) => setFrom(event.target.value)}
          className={FIELD}
        />
      </label>
      <label htmlFor={`${ids}-to`} className="text-[13px] font-medium">
        Last day <span className="font-normal text-[var(--mute)]">(blank for one day)</span>
        <input
          id={`${ids}-to`}
          type="date"
          value={to}
          min={from}
          onChange={(event) => setTo(event.target.value)}
          className={FIELD}
        />
      </label>
      <label htmlFor={`${ids}-reason`} className="text-[13px] font-medium sm:col-span-2">
        Reason <span className="font-normal text-[var(--mute)]">(optional; seen by you, admins and moderators)</span>
        <textarea
          id={`${ids}-reason`}
          rows={2}
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={FIELD}
        />
      </label>
      {error && (
        <p role="alert" className="text-[13px] sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex gap-2 sm:col-span-2">
        <button type="submit" disabled={busy || !from} className="cal-primary cursor-pointer disabled:opacity-50">
          {busy ? 'Sending…' : 'Send request'}
        </button>
        <button type="button" onClick={onCancel} className="cal-control cursor-pointer px-3">
          Cancel
        </button>
      </div>
    </form>
  )
}

function Row({
  request,
  mine,
  canAnswer,
  onChanged,
}: {
  request: LeaveRequest
  mine: boolean
  canAnswer: boolean
  onChanged: () => void
}) {
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const waiting = request.status === 'pending'
  const about = `${request.personName}, ${datesOf(request)}`

  const run = async (work: Promise<string | null>) => {
    setBusy(true)
    const failure = await work
    setBusy(false)
    setError(failure ?? '')
    if (failure) return
    setComment('')
    onChanged()
  }
  const answer = (decision: LeaveDecision) => run(send('PATCH', { id: request.id, decision, comment }))

  return (
    <li className="border-t border-[var(--cal-line)] px-5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
        <div className="text-[13px]">
          {canAnswer && <span className="font-medium">{request.personName} · </span>}
          <span className={canAnswer ? '' : 'font-medium'}>{datesOf(request)}</span>
        </div>
        <span
          className={`text-xs ${request.status === 'rejected' ? 'text-[var(--danger)]' : request.status === 'approved' ? 'font-medium' : 'text-[var(--mute)]'}`}
        >
          {STATUS[request.status]}
          {request.decidedBy && (request.status === 'approved' || request.status === 'rejected')
            ? ` by ${request.decidedBy}`
            : ''}
        </span>
      </div>
      {request.reason && <div className="mt-0.5 break-words text-[13px] text-[var(--mute)]">{request.reason}</div>}
      {request.comment && (
        <div className="mt-1 break-words text-[13px]">
          <span className="text-[var(--mute)]">Admin comment: </span>
          {request.comment}
        </div>
      )}
      {waiting && (canAnswer || mine) && (
        <div className="mt-2 flex flex-wrap items-center gap-1">
          {canAnswer && (
            <>
              <input
                type="text"
                aria-label={`Comment for ${about}`}
                placeholder="Add a comment (optional)"
                maxLength={500}
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                className={`${FIELD} !mt-0 mr-1 sm:max-w-xs`}
              />
              <button
                type="button"
                disabled={busy}
                aria-label={`Approve ${about}`}
                onClick={() => void answer('approved')}
                className="cal-primary cursor-pointer disabled:opacity-50"
              >
                Approve
              </button>
              <button
                type="button"
                disabled={busy}
                aria-label={`Reject ${about}`}
                onClick={() => void answer('rejected')}
                className="cal-control cursor-pointer px-3 disabled:opacity-50"
              >
                Reject
              </button>
              {comment.trim() && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void answer('comment')}
                  className="cal-control cursor-pointer px-3 disabled:opacity-50"
                >
                  Comment only
                </button>
              )}
            </>
          )}
          {mine && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(send('DELETE', undefined, `?id=${request.id}`))}
              className={`cal-control cursor-pointer px-3 disabled:opacity-50 ${canAnswer ? '' : '-ml-3'}`}
            >
              Withdraw
            </button>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="text-[13px]">
          {error}
        </p>
      )}
    </li>
  )
}

/**
 * Leave requests. Everyone asks for their own and sees the answer; an admin sees everybody's and approves, rejects or
 * comments. Approved leave goes on the calendar by itself.
 */
export function LeaveRequests({
  requests,
  userId,
  canAnswer,
  today,
}: {
  requests: LeaveRequest[]
  userId: string
  canAnswer: boolean
  today: string
}) {
  const router = useRouter()
  const [asking, setAsking] = useState(false)
  const lists = [
    { title: 'Waiting', rows: requests.filter((request) => request.status === 'pending') },
    { title: 'Answered', rows: requests.filter((request) => request.status !== 'pending') },
  ].filter((list) => list.rows.length > 0)

  return (
    <div className="cal-root flex w-full min-w-0 max-w-4xl flex-col gap-5 text-[var(--text)]">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-heading)]">Leave requests</h1>
        {!asking && lists.length > 0 && (
          <button type="button" className="btn-primary min-h-11" onClick={() => setAsking(true)}>
            Request leave
          </button>
        )}
      </header>

      {asking && (
        <AskForm
          today={today}
          onCancel={() => setAsking(false)}
          onDone={() => {
            setAsking(false)
            router.refresh()
          }}
        />
      )}

      {lists.length === 0 && !asking && (
        <div className="cal-card flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-[15px] font-bold text-[var(--text-heading)]">No leave requests yet</h2>
            <div className="mt-0.5 text-[13px] text-[var(--mute)]">
              {canAnswer
                ? 'When someone asks for leave, you approve or reject it here.'
                : 'Ask for the days you need. An admin answers, and approved leave goes on the calendar.'}
            </div>
          </div>
          <button type="button" className="btn-primary min-h-11 whitespace-nowrap" onClick={() => setAsking(true)}>
            Request leave
          </button>
        </div>
      )}
      {lists.map((list) => (
        <section key={list.title} aria-label={list.title} className="cal-card">
          <h2 className="px-5 py-3 text-[15px] font-bold text-[var(--text-heading)]">{list.title}</h2>
          <ul>
            {list.rows.map((request) => (
              <Row
                key={request.id}
                request={request}
                mine={request.userId === userId}
                canAnswer={canAnswer}
                onChanged={() => router.refresh()}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
