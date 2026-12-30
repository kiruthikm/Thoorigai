import { Button } from '@/components/ui/button'
import { formatIndiaDate, indiaToday } from '@/lib/dates'
import { hasDropped, isStudying } from '@/lib/study-status'
import type { Student } from '@/lib/types'
import type { StudyStatusDialogMode } from './StudyStatusDialog'

/** Says that the student is on hold or has dropped out, since when and why, with what can be done about it. */
export function AwayNotice({
  student,
  reason,
  canDrop,
  onAction,
  onRefund,
  noRefund,
}: {
  student: Student
  reason?: string
  /** Admins and moderators: they drop students and bring back the ones who dropped. */
  canDrop: boolean
  onAction: (mode: StudyStatusDialogMode) => void
  /** Set when the student can be given money back. */
  onRefund?: () => void
  /** Why they cannot, when they have paid. */
  noRefund?: string
}) {
  if (isStudying(student) || !student.awaySince) return null
  const dropped = hasDropped(student)
  const today = indiaToday()
  const from = `${student.awaySince > today ? 'from' : dropped ? 'on' : 'since'} ${formatIndiaDate(student.awaySince)}`
  const due = student.expectedReturnOn
  return (
    <section
      aria-label={dropped ? 'Dropped out' : 'On hold'}
      className="flex flex-col gap-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0 space-y-1 text-sm text-[var(--text)]">
        <h2 className="text-base font-bold text-[var(--text-heading)]">
          {dropped ? 'Dropped out' : 'On hold'} {from}
        </h2>
        {!dropped && (
          <p className={due && due <= today ? 'font-semibold text-amber-800' : 'text-[var(--mute)]'}>
            {due
              ? `${due <= today ? 'Was due back' : 'Expected back'} ${formatIndiaDate(due)}`
              : 'No return date given'}
          </p>
        )}
        {reason && <p className="[overflow-wrap:anywhere]">{reason}</p>}
        {noRefund && <p className="text-[var(--mute)]">{noRefund}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {!dropped && (
          <Button variant="outline" size="sm" onClick={() => onAction('change')} className="text-xs font-semibold">
            Change
          </Button>
        )}
        {!dropped && canDrop && (
          <Button variant="outline" size="sm" onClick={() => onAction('drop')} className="text-xs font-semibold">
            Dropped out
          </Button>
        )}
        {onRefund && (
          <Button variant="outline" size="sm" onClick={onRefund} className="text-xs font-semibold">
            Refund
          </Button>
        )}
        {(!dropped || canDrop) && (
          <Button size="sm" onClick={() => onAction('resume')} className="btn-primary min-h-9 px-4 text-xs">
            Resume
          </Button>
        )}
      </div>
    </section>
  )
}
