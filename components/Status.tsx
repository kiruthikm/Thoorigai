import type { StudentStatus, StudyStatus } from '@/lib/types'

/** Whether the fee is paid. A dropped-out student with a fee left gets no label: nobody is collecting it. */
export function Status({ status, studyStatus }: { status: StudentStatus; studyStatus?: StudyStatus }) {
  if (studyStatus === 'dropped' && status !== 'Fully Paid') return null
  return <span className={'status ' + (status === 'Fully Paid' ? 'status-paid' : 'status-pending')}>{status}</span>
}
