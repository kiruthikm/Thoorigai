import { paiseToRupees } from '@/lib/money'
import { normalizeJoined } from '@/lib/supabase/relations'
import type { Payment, Refund, RefundItem } from '@/lib/types'

/** What a refund select must ask for: the student, and the invoices the money is taken from. */
export const REFUND_SELECT = `
  id, number, student_id, amount, taxable_value, cgst, sgst, grand_total, refund_date, method, transaction_id, reason,
  cancelled_at, cancel_reason,
  students ( register_id, name, phone, course ),
  refund_items ( amount, taxable_value, cgst, sgst, gst_rate, payments ( invoice, payment_date ) )
`

/** What a payment select must ask for to know how much of it was given back. */
export const PAYMENT_REFUNDS_SELECT = 'refund_items ( taxable_value, cgst, sgst, refunds ( number, cancelled_at ) )'

const rupees = (value: unknown) => paiseToRupees(Number(value ?? 0))
const text = (value: unknown) => (value ? String(value) : undefined)
const day = (value: unknown) => (value ? String(value).slice(0, 10) : '')
type Row = Record<string, unknown>

function itemFromRow(row: Row): RefundItem {
  const payment = normalizeJoined(row.payments as Row | Row[] | null)
  return {
    invoice: String(payment?.invoice ?? ''),
    paymentDate: day(payment?.payment_date),
    taxableValue: rupees(row.taxable_value),
    cgst: rupees(row.cgst),
    sgst: rupees(row.sgst),
    gstRate: Number(row.gst_rate ?? 0),
  }
}

export function refundFromRow(row: Row): Refund {
  const student = normalizeJoined(row.students as Row | Row[] | null)
  const items = Array.isArray(row.refund_items) ? (row.refund_items as Row[]) : []
  return {
    id: String(row.id),
    number: String(row.number),
    student: String(student?.name ?? ''),
    studentId: Number(student?.register_id ?? 0),
    phone: text(student?.phone),
    course: text(student?.course),
    amount: rupees(row.amount),
    taxableValue: rupees(row.taxable_value),
    cgst: rupees(row.cgst),
    sgst: rupees(row.sgst),
    grandTotal: rupees(row.grand_total),
    refundDate: day(row.refund_date),
    method: String(row.method),
    transactionId: text(row.transaction_id),
    reason: text(row.reason),
    // Newest invoice first, the order the money was taken in.
    items: items
      .map(itemFromRow)
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || b.invoice.localeCompare(a.invoice)),
    cancelledAt: text(row.cancelled_at),
    cancelReason: text(row.cancel_reason),
  }
}

/** The refunds that count against a payment, from the row's `refund_items`. Undefined when there are none. */
export function paymentRefundsFromRow(raw: unknown): Payment['refunds'] {
  if (!Array.isArray(raw)) return undefined
  const refunds = (raw as Row[]).flatMap((item) => {
    const refund = normalizeJoined(item.refunds as Row | Row[] | null)
    if (!refund || refund.cancelled_at) return []
    const paise = Number(item.taxable_value ?? 0) + Number(item.cgst ?? 0) + Number(item.sgst ?? 0)
    return [{ number: String(refund.number), amount: paiseToRupees(paise) }]
  })
  return refunds.length > 0 ? refunds : undefined
}

/** Rupees given back on a payment. */
export function refundedAmount(payment: Pick<Payment, 'refunds'>): number {
  return paiseToRupees((payment.refunds ?? []).reduce((sum, refund) => sum + Math.round(refund.amount * 100), 0))
}

export function refundHref(number: string): string {
  return `/invoices/refund/${encodeURIComponent(number)}`
}

/**
 * How many classes were held for a student before they left; a refund is possible only when it is none.
 * refund_student() in the database decides by the same rule: any mark, whatever it says.
 */
export function classesHeldBefore(attendance: readonly { sessionDate: string }[], awaySince: string): number {
  return new Set(attendance.map((mark) => mark.sessionDate).filter((date) => date < awaySince)).size
}
