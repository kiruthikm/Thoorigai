import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { requirePermission } from '@/lib/auth/current-profile'
import { can } from '@/lib/auth/permissions'
import { getStudentDetail } from '@/modules/students/service'
import { CertificatePrintDynamic } from '@/modules/certificates/components/CertificatePrintDynamic'
import { getCertificateCourse } from '@/modules/certificates/service'

export const metadata: Metadata = { title: 'Student certificate' }

export default async function NewCertificatePage({ params }: PageProps<'/students/[registerId]/certificate'>) {
  // The same permission the certificates API checks: admins and moderators issue certificates.
  const { role } = await requirePermission('certificates', 'create')
  const { registerId: rawId } = await params
  const registerId = Number(rawId)
  if (!Number.isSafeInteger(registerId) || registerId <= 0) notFound()
  const result = await getStudentDetail(registerId)
  if (!result) notFound()
  // A student holds one certificate at a time, so a second one would be refused: open the one they have.
  if (result.courseCertificateId) redirect(`/certificates/${encodeURIComponent(result.courseCertificateId)}`)
  const course = await getCertificateCourse(result.student.course)
  return (
    <CertificatePrintDynamic
      student={result.student}
      course={course}
      canEditIssued={can(role, 'certificates', 'update')}
    />
  )
}
