'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, CalendarClock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModalFrame } from '@/components/shared/ModalFrame'
import { SlidingTabList, tabState } from '@/components/shared/SlidingTabList'
import { useDialog } from '@/lib/hooks/useDialog'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import { addDaysIso, formatIndiaDate, indiaToday } from '@/lib/dates'
import { batchEndAfterBreaks, closedDaysOf } from '@/lib/batch-schedule'
import { money } from '@/lib/formatters'
import type { Student } from '@/lib/types'

/** 'leave' lets admins and moderators choose between a hold and dropping out; staff can only put on hold. */
export type StudyStatusDialogMode = 'leave' | 'change' | 'drop' | 'resume'

const FIELD_LABEL = 'block text-xs font-bold text-[var(--text)]'
const FIELD_CONTROL =
  'mt-1.5 h-10 w-full rounded-full border border-[var(--border)] bg-[var(--panel)] px-3.5 text-xs text-[var(--text)] focus:border-[var(--g1)] focus:outline-none focus:ring-1 focus:ring-[var(--g1)]'
const FIELD_HINT = 'mt-1.5 block text-[11px] font-normal text-[var(--mute)]'

export function StudyStatusDialog({
  student,
  mode,
  canDrop,
  balance,
  cameToday = false,
  reason: currentReason = '',
  closedDays,
  onClose,
}: {
  student: Student
  mode: StudyStatusDialogMode
  /** Admins and moderators. */
  canDrop: boolean
  /** Rupees still owed; 0 when the viewer may not see fees. */
  balance: number
  /** They were marked present today, so their time away starts tomorrow. */
  cameToday?: boolean
  /** The reason on the current hold, when changing it. */
  reason?: string
  /** The days the calendar closes student classes, for the new end date shown when resuming. */
  closedDays?: readonly string[]
  onClose: () => void
}) {
  const router = useRouter()
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialog(true, onClose, dialogRef)
  const today = indiaToday()
  const [action, setAction] = useState<'hold' | 'change' | 'drop' | 'resume'>(mode === 'leave' ? 'hold' : mode)
  const tomorrow = addDaysIso(today, 1)
  const [day, setDay] = useState(
    mode === 'resume'
      ? student.awaySince && student.awaySince > today
        ? student.awaySince
        : today
      : cameToday
        ? tomorrow
        : today,
  )
  const [expected, setExpected] = useState(mode === 'change' ? (student.expectedReturnOn ?? '') : '')
  const [reason, setReason] = useState(mode === 'change' ? currentReason : '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const text = {
    hold: { title: 'Put on hold', save: 'Put on hold' },
    change: { title: 'Change hold', save: 'Save changes' },
    drop: { title: 'Mark as dropped out', save: 'Mark as dropped out' },
    resume: { title: 'Resume student', save: 'Resume' },
  }[action]

  const newEnd =
    action === 'resume' && student.awaySince && day
      ? batchEndAfterBreaks(
          student.batchEndDate ?? null,
          student.batchStartDate,
          [{ startedOn: student.awaySince, endedOn: day }],
          student.classDays,
          closedDaysOf(closedDays),
        )
      : null

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const holdDetails = { expectedReturnOn: expected || null, reason: reason.trim() }
    const body =
      action === 'hold'
        ? { action, startedOn: day, ...holdDetails }
        : action === 'change'
          ? { action, ...holdDetails }
          : action === 'drop'
            ? { action, startedOn: day, reason: reason.trim() }
            : { action, backOn: day }
    setSaving(true)
    setError(null)
    try {
      const res = await fetch(`/api/students/status?registerId=${student.registerId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      if (!res.ok) throw new Error(apiErrorMessage(await res.json().catch(() => null), 'Could not save the change.'))
      onClose()
      router.refresh()
    } catch (err) {
      setError(errorMessage(err, 'Could not save the change.'))
      setSaving(false)
    }
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      ariaLabel={text.title}
      title={text.title}
      subtitle={`${student.name} · TAI-${student.registerId}`}
      icon={<CalendarClock size={18} aria-hidden="true" />}
      onClose={onClose}
      closeDisabled={saving}
      solid
    >
      <form onSubmit={save} className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
        {mode === 'leave' && canDrop && (
          <SlidingTabList
            role="group"
            value={action}
            aria-label="What happened"
            className="grid grid-cols-2 rounded-full bg-[var(--panel)] p-1"
          >
            {(pill) =>
              (['hold', 'drop'] as const).map((value) => {
                const state = tabState(action === value, pill)
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={action === value}
                    onClick={() => setAction(value)}
                    className={`min-h-10 cursor-pointer rounded-full text-xs font-bold ${state.className}`}
                    style={state.style}
                  >
                    {value === 'hold' ? 'On hold' : 'Dropped out'}
                  </button>
                )
              })
            }
          </SlidingTabList>
        )}

        {action !== 'change' && (
          <label className={FIELD_LABEL}>
            {action === 'resume' ? 'First day back' : 'First day away'}
            <input
              type="date"
              required
              min={action === 'resume' ? student.awaySince : '2020-01-01'}
              max={
                action === 'resume'
                  ? student.awaySince && student.awaySince > today
                    ? student.awaySince
                    : today
                  : tomorrow
              }
              value={day}
              onChange={(e) => setDay(e.target.value)}
              className={FIELD_CONTROL}
            />
          </label>
        )}

        {(action === 'hold' || action === 'change') && (
          <label className={FIELD_LABEL}>
            Expected back (optional)
            <input
              type="date"
              min={addDaysIso((action === 'change' ? student.awaySince : day) || today, 1)}
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              className={FIELD_CONTROL}
            />
            <span className={FIELD_HINT}>
              The dashboard reminds you on this date. They stay on hold until someone resumes them.
            </span>
          </label>
        )}

        {action !== 'resume' && (
          <label className={FIELD_LABEL}>
            {action === 'drop' ? 'Reason' : 'Reason (optional)'}
            <textarea
              rows={2}
              required={action === 'drop'}
              minLength={action === 'drop' ? 3 : undefined}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="mt-1.5 w-full rounded-[14px] border border-[var(--border)] bg-[var(--panel)] px-3.5 py-2.5 text-xs text-[var(--text)] focus:border-[var(--g1)] focus:outline-none focus:ring-1 focus:ring-[var(--g1)]"
            />
          </label>
        )}

        {action === 'hold' && (
          <p className="text-xs text-[var(--mute)]">
            Attendance is not counted while on hold. When they resume, the end date moves by the class days they missed.
            {balance > 0 && ` Their ${money(balance)} balance shows as on hold, not pending.`}
          </p>
        )}
        {action === 'drop' && (
          <p className="text-xs text-[var(--mute)]">
            They leave the student list and attendance. Their record is kept, and they can be resumed later.
            {balance > 0 && ` The unpaid ${money(balance)} is no longer counted as pending.`}
          </p>
        )}
        {action === 'resume' && newEnd && newEnd !== student.batchEndDate && (
          <p className="text-xs text-[var(--mute)]">
            The batch end date moves from {formatIndiaDate(student.batchEndDate!)} to {formatIndiaDate(newEnd)}.
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-[#b53c37]"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
            className="min-h-9 rounded-full px-4 text-xs font-semibold"
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="btn-primary min-h-9 px-4 text-xs">
            {saving ? 'Saving…' : text.save}
          </Button>
        </div>
      </form>
    </ModalFrame>
  )
}
