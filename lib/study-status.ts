import type { Student, StudyStatus } from '@/lib/types'

export const STUDY_STATUS_LABEL: Record<StudyStatus, string> = {
  active: 'Active',
  on_hold: 'On hold',
  dropped: 'Dropped out',
}

type Studying = Pick<Student, 'studyStatus'>

/** Attending as usual: not on hold and not dropped out. */
export function isStudying(student: Studying): boolean {
  return !student.studyStatus || student.studyStatus === 'active'
}

export function isOnHold(student: Studying): boolean {
  return student.studyStatus === 'on_hold'
}

export function hasDropped(student: Studying): boolean {
  return student.studyStatus === 'dropped'
}

/**
 * What a student counts for in the total of course fees: the whole fee, or only what they paid once they have dropped
 * out, because nobody will collect the rest. So collected + pending + on hold always adds up to the total.
 */
export function countedFee(student: Pick<Student, 'studyStatus' | 'total' | 'paid'>): number {
  return hasDropped(student) ? Math.min(student.paid, student.total) : student.total
}
