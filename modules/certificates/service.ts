import 'server-only'

import { createClient } from '@/lib/supabase/server'
import { listCertificates } from '@/lib/server-data'
import { getStudentDetail } from '@/modules/students/service'
import type { CertificateRecord, Student } from '@/lib/types'
import { certificateStudioFields, courseStudioFields, durationLabel, type CertificateCourse } from '@/lib/studios'

export async function listCertificatePage(options: {
  page: number
  pageSize: number
  search: string
  sort: string
  direction: 'asc' | 'desc'
  categoryId?: string
  course?: string
}) {
  const supabase = await createClient()
  const sort = ['issue_date', 'student_name', 'certificate_id'].includes(options.sort)
    ? (options.sort as 'issue_date' | 'student_name' | 'certificate_id')
    : 'issue_date'
  return listCertificates(supabase, {
    ...options,
    sort,
    direction: options.direction,
    categoryId: options.categoryId,
    course: options.course,
  })
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getCertificateDetail(certificateIdentifier: string) {
  const supabase = await createClient()
  const cleanId = decodeURIComponent(certificateIdentifier)
    .trim()
    .replace(/^['"]|['"]$/g, '')
  if (!cleanId) return null

  const isUuid = UUID_REGEX.test(cleanId)
  const isNumeric = /^\d+$/.test(cleanId)
  const taiMatch = /^tai-(\d+)$/i.exec(cleanId)
  const studentRegId = isNumeric ? Number(cleanId) : taiMatch ? Number(taiMatch[1]) : null

  let query = supabase.from('certificates').select('*')
  if (isUuid) {
    query = query.or(`certificate_id.eq.${cleanId},id.eq.${cleanId}`)
  } else if (studentRegId !== null) {
    query = query.or(`certificate_id.ilike.${cleanId},student_register_id.eq.${studentRegId}`)
  } else {
    query = query.ilike('certificate_id', cleanId)
  }

  const { data: cert, error } = await query.order('issue_date', { ascending: false }).limit(1).maybeSingle()

  if (error || !cert) return null

  // Fetch verification code from verifiable_documents checking both cert.id and cert.certificate_id
  const { data: doc } = await supabase
    .from('verifiable_documents')
    .select('verification_code')
    .in('reference_id', [String(cert.id), String(cert.certificate_id)])
    .eq('doc_type', 'certificate')
    .limit(1)
    .maybeSingle()

  // Fetch student detail if exists
  let studentData: Student | null = null
  if (cert.student_register_id) {
    try {
      const studentRes = await getStudentDetail(Number(cert.student_register_id))
      studentData = studentRes?.student ?? null
    } catch {
      studentData = null
    }
  }

  const certificateRecord: CertificateRecord = {
    id: String(cert.id),
    certificateId: String(cert.certificate_id),
    studentRowId: cert.student_id ? String(cert.student_id) : undefined,
    studentRegisterId: Number(cert.student_register_id),
    studentName: String(cert.student_name),
    courseName: String(cert.course_name),
    startDate: cert.start_date ? String(cert.start_date) : undefined,
    endDate: cert.end_date ? String(cert.end_date) : undefined,
    issueDate: String(cert.issue_date),
    skills: Array.isArray(cert.skills) ? cert.skills : [],
    directorName: cert.director_name ? String(cert.director_name) : undefined,
    trainerName: cert.trainer_name ? String(cert.trainer_name) : undefined,
    verificationCode: doc?.verification_code,
    revokedAt: cert.revoked_at ? String(cert.revoked_at) : undefined,
    ...certificateStudioFields(cert),
  }

  const fallbackStudent: Student = studentData ?? {
    id: String(cert.student_id || cert.id),
    registerId: Number(cert.student_register_id),
    name: String(cert.student_name),
    course: String(cert.course_name),
    batch: cert.start_date || cert.issue_date,
    total: 0,
    paid: 0,
    phone: '',
    status: 'Fully Paid',
  }

  return {
    certificate: certificateRecord,
    student: fallbackStudent,
  }
}

/** The course details a new certificate takes, for the preview on the issue page. */
export async function getCertificateCourse(courseName: string): Promise<CertificateCourse> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('courses')
    .select('studio, program_type, certificate_name, duration')
    .eq('name', courseName)
    .maybeSingle()
  if (error) throw error
  const { studio, programType, certificateName } = courseStudioFields(data ?? {})
  return { studio, programType, title: certificateName ?? courseName, duration: durationLabel(data?.duration) }
}
