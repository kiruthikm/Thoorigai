import 'server-only'
import { createHash } from 'node:crypto'
import { can } from '@/lib/auth/permissions'
import { getCurrentProfile } from '@/lib/auth/current-profile'
import { indiaToday } from '@/lib/dates'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/http/errors'
import { formatINR, rupeesToPaise } from '@/lib/money'
import { REFUND_SELECT, refundFromRow, refundHref } from '@/lib/refunds'
import { createClient } from '@/lib/supabase/server'
import { fetchAllRows } from '@/lib/supabase/fetch-all'
import type { Refund } from '@/lib/types'
import { generateVerificationCode } from '@/lib/utils'
import { createNotification } from '@/modules/notifications/service'
import { idempotencyKeySchema, type CancelRefundInput, type RefundInput } from './schema'

function refundError(error: { message?: string; code?: string }): never {
  const message = error.message ?? ''
  const held = message.match(/REFUND_CLASSES_HELD: (\d+)/)
  if (held)
    throw new ConflictError(
      `No refund: ${held[1]} ${held[1] === '1' ? 'class was' : 'classes were'} held before this student left.`,
    )
  if (message.includes('REFUND_NOT_DROPPED'))
    throw new ConflictError('Mark the student as dropped out before recording a refund.')
  if (message.includes('REFUND_EXCEEDS_PAID'))
    throw new ValidationError('The refund is more than the student has paid.')
  if (message.includes('REFUND_AMOUNT_INVALID')) throw new ValidationError('Enter the amount to refund.')
  if (message.includes('REFUND_REASON_REQUIRED') || message.includes('CANCEL_REASON_REQUIRED'))
    throw new ValidationError('Give a reason of at least 3 characters.')
  if (message.includes('REFUND_REFERENCE_TOO_LONG'))
    throw new ValidationError('The reference can be up to 100 characters.')
  if (message.includes('REFUND_DATE_IN_FUTURE')) throw new ValidationError('The refund date cannot be in the future.')
  if (message.includes('REFUND_BEFORE_PAYMENT'))
    throw new ValidationError('The refund date cannot be before the payment it gives back.')
  if (message.includes('INVALID_PAYMENT_METHOD')) throw new ValidationError('Choose a payment method from the list.')
  if (message.includes('CERTIFICATE_ISSUED'))
    throw new ConflictError('This student has a certificate. Revoke the certificate before recording a refund.')
  if (message.includes('REFUND_CANCEL_EXCEEDS_FEE'))
    throw new ConflictError('The student has paid again since. Counting this money too would be more than their fee.')
  if (message.includes('REFUND_ALREADY_CANCELLED')) throw new ConflictError('This refund is already cancelled.')
  if (message.includes('REFUND_NOT_FOUND')) throw new NotFoundError('Refund not found.')
  if (message.includes('STUDENT_NOT_FOUND')) throw new NotFoundError('Student not found.')
  if (message.includes('IDEMPOTENCY_KEY_REUSED'))
    throw new ConflictError('Idempotency-Key was already used for a different request.')
  if (error.code === '42501') throw new ForbiddenError(message || 'You are not allowed to do this.')
  throw error
}

/**
 * Records money given back to a student who dropped out before any class was held (admins and moderators). The
 * database picks the invoices, newest first, and works out the GST taken back on each.
 */
export async function createRefund(input: RefundInput, idempotencyKey: string | null) {
  const profile = await getCurrentProfile()
  if (!can(profile.role, 'payments', 'create')) throw new ForbiddenError()
  const key = idempotencyKeySchema.safeParse(idempotencyKey)
  if (!key.success) throw new ValidationError('The Idempotency-Key header is required.')
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('refund_student', {
    p_idempotency_key: key.data,
    p_request_hash: createHash('sha256').update(JSON.stringify(input)).digest('hex'),
    p_register_id: input.registerId,
    p_amount: rupeesToPaise(input.amount),
    p_refund_date: input.date ?? indiaToday(),
    p_method: input.method,
    p_transaction_id: input.transactionId?.trim() ?? '',
    p_reason: input.reason,
    p_verification_code: generateVerificationCode(10),
  })
  if (error) refundError(error)
  const result = data as { refund: Record<string, unknown>; student_name: string }
  const number = String(result.refund.number)
  void createNotification(
    {
      recipientRole: 'admin',
      title: 'Refund Recorded',
      message: `${number}: ${formatINR(Number(result.refund.grand_total))} given back to ${result.student_name}.`,
      type: 'warning',
      link: refundHref(number),
      entityType: 'refund',
      entityId: String(result.refund.id),
    },
    profile.id,
  )
  return { number }
}

/** Cancels a refund recorded by mistake (admins only): it keeps its number, and the money counts as paid again. */
export async function cancelRefund(input: CancelRefundInput) {
  const profile = await getCurrentProfile()
  if (!can(profile.role, 'payments', 'update')) throw new ForbiddenError()
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('cancel_refund', { p_refund_id: input.refundId, p_reason: input.reason })
  if (error) refundError(error)
  const refund = (data as { refund: Record<string, unknown> }).refund
  void createNotification(
    {
      recipientRole: 'admin',
      title: 'Refund Cancelled',
      message: `Refund ${String(refund.number)} was cancelled: ${input.reason}`,
      type: 'warning',
      link: refundHref(String(refund.number)),
      entityType: 'refund',
      entityId: String(refund.id),
    },
    profile.id,
  )
  return { cancelled: true, number: String(refund.number) }
}

/** One student's refunds, newest first, cancelled ones included. */
export async function listStudentRefunds(
  supabase: Awaited<ReturnType<typeof createClient>>,
  studentRowId: string,
): Promise<Refund[]> {
  const { data, error } = await supabase
    .from('refunds')
    .select(REFUND_SELECT)
    .eq('student_id', studentRowId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []).map((row) => refundFromRow(row))
}

export async function getRefundByNumber(number: string): Promise<Refund | null> {
  if (!can((await getCurrentProfile()).role, 'payments', 'read')) throw new ForbiddenError()
  const supabase = await createClient()
  const { data, error } = await supabase.from('refunds').select(REFUND_SELECT).eq('number', number).maybeSingle()
  if (error) throw error
  if (!data) return null
  const { data: document, error: documentError } = await supabase
    .from('verifiable_documents')
    .select('verification_code')
    .eq('doc_type', 'refund')
    .eq('reference_id', String(data.id))
    .maybeSingle()
  if (documentError) throw documentError
  return { ...refundFromRow(data), verificationCode: document?.verification_code ?? undefined }
}

/** Every refund that counts, for the reports. RLS lets only admins and moderators read them. */
export async function getAllRefunds(): Promise<Refund[]> {
  const supabase = await createClient()
  const rows = await fetchAllRows<Record<string, unknown>>((from, to) =>
    supabase
      .from('refunds')
      .select(REFUND_SELECT)
      .is('cancelled_at', null)
      .order('refund_date', { ascending: false })
      .order('id', { ascending: false })
      .range(from, to),
  )
  return rows.map(refundFromRow)
}
