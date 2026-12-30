import type { Student } from '@/lib/types'
import { STUDY_STATUS_LABEL, isOnHold, isStudying } from '@/lib/study-status'

/** "On hold" or "Dropped out" in plain coloured text; nothing for a student who is attending. */
export function StudyStatusLabel({
  student,
  className = '',
}: {
  student: Pick<Student, 'studyStatus'>
  className?: string
}) {
  if (isStudying(student)) return null
  const tone = isOnHold(student) ? 'text-amber-800' : 'text-slate-500'
  return (
    <span className={`text-[11px] font-semibold ${tone} ${className}`}>{STUDY_STATUS_LABEL[student.studyStatus!]}</span>
  )
}
