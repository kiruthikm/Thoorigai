import { refundFromRow } from '@/lib/refunds'

/** What `public_verify_refund` returns. Amounts are in paise; the reason is not among them. */
export type RefundRow = {
  refund: Record<string, unknown>
  student: { register_id: number; name: string; phone: string | null; course: string | null }
  gstin: string | null
}

/** The printed refund receipt's contents, as the signed-in page shows them. */
export function refundSheetFromRow(code: string, row: RefundRow) {
  return {
    refund: { ...refundFromRow({ ...row.refund, students: row.student }), verificationCode: code },
    gstin: row.gstin,
  }
}
