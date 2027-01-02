import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { listCertificates } from '@/lib/server-data'
import { certificateSchema, certificateUpdateSchema } from '@/lib/validation'
import { generateVerificationCode } from '@/lib/utils'
import type { CertificateRecord } from '@/lib/types'
import z from 'zod'
import { unexpectedApiError } from '@/lib/api-response'
import { pagePaginationFromSearchParams } from '@/lib/pagination'
import { withApi } from '@/lib/http/handler'
import { rolesFor } from '@/lib/auth/permissions'
import { forgetCachedCredentials } from '@/lib/verification/invalidate'
import { certificateStudioFields } from '@/lib/studios'

// F-29: authentication, the admin check, CSRF, rate limiting and body validation happen in withApi.
async function getCertificates(request: Request, supabase: SupabaseClient) {
  try {
    const pagination = pagePaginationFromSearchParams(new URL(request.url).searchParams)
    const result = await listCertificates(supabase, { page: pagination.page, pageSize: pagination.pageSize })
    const mapped: CertificateRecord[] = result.data.map((row) => ({
      revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
      revokeReason: row.revoke_reason ? String(row.revoke_reason) : undefined,
      id: String(row.id),
      certificateId: String(row.certificate_id),
      studentRowId: row.student_id ? String(row.student_id) : undefined,
      studentRegisterId: Number(row.student_register_id),
      courseName: String(row.course_name),
      studentName: String(row.student_name),
      startDate: row.start_date ? String(row.start_date) : undefined,
      endDate: row.end_date ? String(row.end_date) : undefined,
      issueDate: String(row.issue_date),
      skills: Array.isArray(row.skills) ? row.skills : undefined,
      directorName: row.director_name ? String(row.director_name) : undefined,
      trainerName: row.trainer_name ? String(row.trainer_name) : undefined,
      customNote: row.custom_note ? String(row.custom_note) : undefined,
      issuedAt: row.issued_at ? String(row.issued_at) : undefined,
      verificationCode: row.verification_code ? String(row.verification_code) : undefined,
      ...certificateStudioFields(row),
    }))
    return NextResponse.json({ ...result, data: mapped })
  } catch (error) {
    return unexpectedApiError(error, 'Unable to load certificates')
  }
}

function certificateRecord(row: Record<string, unknown>, verificationCode?: string): CertificateRecord {
  return {
    id: String(row.id),
    certificateId: String(row.certificate_id),
    studentRowId: row.student_id ? String(row.student_id) : undefined,
    studentRegisterId: Number(row.student_register_id),
    courseName: String(row.course_name),
    studentName: String(row.student_name),
    startDate: row.start_date ? String(row.start_date) : undefined,
    endDate: row.end_date ? String(row.end_date) : undefined,
    issueDate: String(row.issue_date),
    skills: Array.isArray(row.skills) ? (row.skills as string[]) : undefined,
    directorName: row.director_name ? String(row.director_name) : undefined,
    trainerName: row.trainer_name ? String(row.trainer_name) : undefined,
    customNote: row.custom_note ? String(row.custom_note) : undefined,
    issuedAt: row.issued_at ? String(row.issued_at) : undefined,
    revokedAt: row.revoked_at ? String(row.revoked_at) : undefined,
    revokeReason: row.revoke_reason ? String(row.revoke_reason) : undefined,
    verificationCode,
    ...certificateStudioFields(row),
  }
}

const CERTIFICATE_ERRORS: Record<string, { status: number; message: string }> = {
  STUDENT_AWAY: {
    status: 409,
    message: 'This student is on hold or has dropped out. Resume them before issuing a certificate.',
  },
  STUDENT_NOT_FOUND: { status: 404, message: 'Student not found.' },
  FEES_OUTSTANDING: { status: 409, message: 'Clear the outstanding course fees before issuing a certificate.' },
  CERTIFICATE_EXISTS: {
    status: 409,
    message: 'This student already has a certificate for this course. Open it from Certificates, or revoke it first.',
  },
  CERTIFICATE_DATES_INVALID: {
    status: 400,
    message: 'Check the dates: the start must be before the end and the issue date cannot be in the future.',
  },
  CERTIFICATE_NAME_REQUIRED: { status: 400, message: 'Enter the student name and the name to print.' },
  CERTIFICATE_NOT_FOUND: { status: 404, message: 'Certificate not found.' },
  CERTIFICATE_REVOKED: { status: 409, message: 'This certificate was revoked and can no longer be changed.' },
  certificates_issue_date_from_2020: { status: 400, message: 'The issue date cannot be before 2020. Check the year.' },
}

/** The answer for an error the database raises on purpose; null for anything unexpected. */
function knownCertificateError(message: string) {
  const known = Object.entries(CERTIFICATE_ERRORS).find(([code]) => message.includes(code))
  return known ? NextResponse.json({ error: { message: known[1].message } }, { status: known[1].status }) : null
}

/**
 * Issues a certificate in one database transaction with its verification record (F-certificates):
 * the number comes from a database sequence, each student gets one active certificate per course,
 * and the fee must be fully paid. Student name and course are taken from the student record; the studio and
 * type come from the course, and the name and duration printed may be changed on the issue page.
 */
async function postCertificate(parsedBody: z.infer<typeof certificateSchema>, supabase: SupabaseClient) {
  try {
    const verificationCode = generateVerificationCode(10)
    const { data, error } = await supabase.rpc('issue_certificate', {
      p_student_register_id: parsedBody.studentRegisterId,
      p_issue_date: parsedBody.issueDate ?? null,
      p_start_date: parsedBody.startDate ?? null,
      p_end_date: parsedBody.endDate ?? null,
      p_skills: parsedBody.skills,
      p_director_name: parsedBody.directorName ?? null,
      p_trainer_name: parsedBody.trainerName ?? null,
      p_custom_note: parsedBody.customNote ?? null,
      p_verification_code: verificationCode,
      p_course_title: parsedBody.courseName,
      p_duration: parsedBody.duration,
    })
    if (error) {
      const known = knownCertificateError(error.message)
      if (known) return known
      throw error
    }
    const result = data as { certificate: Record<string, unknown>; verification_code: string }
    return NextResponse.json(
      {
        message: 'Certificate recorded successfully',
        data: certificateRecord(result.certificate, result.verification_code),
      },
      { status: 201 },
    )
  } catch (error) {
    return unexpectedApiError(error, 'Unable to record certificate')
  }
}

export const GET = withApi({ roles: rolesFor('certificates', 'read') }, async ({ request, supabase }) =>
  getCertificates(request, supabase!),
)
export const POST = withApi(
  {
    roles: rolesFor('certificates', 'create'),
    body: certificateSchema,
    userRateLimit: { limit: 10, window: '15 m' },
  },
  async ({ body, supabase }) => postCertificate(body, supabase!),
)

/**
 * PUT /api/certificates — correct what an issued certificate prints (admins only). The number, the student and the
 * verification code stay, so a QR code already printed opens the corrected certificate.
 */
export const PUT = withApi(
  {
    roles: rolesFor('certificates', 'update'),
    body: certificateUpdateSchema,
    userRateLimit: { limit: 30, window: '15 m' },
  },
  async ({ body, supabase }) => {
    const { data, error } = await supabase!.rpc('update_certificate', {
      p_certificate_uuid: body.id,
      p_student_name: body.studentName,
      p_course_title: body.courseName,
      p_duration: body.duration ?? null,
      p_start_date: body.startDate ?? null,
      p_end_date: body.endDate ?? null,
      p_issue_date: body.issueDate,
      p_skills: body.skills,
      p_director_name: body.directorName ?? null,
      p_trainer_name: body.trainerName ?? null,
    })
    if (error) {
      const known = knownCertificateError(error.message)
      if (known) return known
      if (error.code === '42501')
        return NextResponse.json({ error: { message: 'Admin access required.' } }, { status: 403 })
      throw error
    }
    forgetCachedCredentials()
    return NextResponse.json({
      data: certificateRecord(data as Record<string, unknown>),
      message: 'Certificate updated',
    })
  },
)

const revokeSchema = z.object({
  id: z.guid(),
  reason: z.string().trim().min(3, { message: 'Give a reason of at least 3 characters.' }).max(500),
})

/** PATCH /api/certificates — revoke a certificate (admins only). The record stays; its QR stops verifying. */
export const PATCH = withApi(
  { roles: rolesFor('certificates', 'update'), body: revokeSchema, userRateLimit: { limit: 10, window: '1 m' } },
  async ({ body, supabase }) => {
    const { error } = await supabase!.rpc('admin_revoke_certificate', {
      p_certificate_uuid: body.id,
      p_reason: body.reason,
    })
    if (error) {
      if (error.message.includes('CERTIFICATE_NOT_FOUND')) {
        return NextResponse.json({ error: { message: 'Certificate not found or already revoked.' } }, { status: 404 })
      }
      if (error.code === '42501')
        return NextResponse.json({ error: { message: 'Admin access required.' } }, { status: 403 })
      throw error
    }
    forgetCachedCredentials()
    return NextResponse.json({ data: { revoked: true, id: body.id }, message: 'Certificate revoked' })
  },
)
