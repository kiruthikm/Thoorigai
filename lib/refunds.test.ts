import { describe, expect, it } from 'vitest'
import { classesHeldBefore, paymentRefundsFromRow, refundedAmount, refundFromRow } from './refunds'

describe('classesHeldBefore', () => {
  it('counts each day marked before the first day away, whatever the mark', () => {
    const marks = ['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-10', '2026-12-11'].map((sessionDate) => ({
      sessionDate,
    }))
    expect(classesHeldBefore(marks, '2026-12-10')).toBe(2)
    expect(classesHeldBefore(marks, '2026-12-01')).toBe(0)
    expect(classesHeldBefore([], '2026-12-10')).toBe(0)
  })
})

describe('refunds on a payment', () => {
  const item = (number: string, taxable: number, cancelled_at: string | null = null) => ({
    taxable_value: taxable,
    cgst: 900,
    sgst: 900,
    refunds: { number, cancelled_at },
  })
  it('adds up the ones that count and leaves out cancelled ones', () => {
    const refunds = paymentRefundsFromRow([item('REF1', 10000), item('REF2', 5010), item('REF3', 99999, '2026-12-30')])
    expect(refunds).toEqual([
      { number: 'REF1', amount: 118 },
      { number: 'REF2', amount: 68.1 },
    ])
    expect(refundedAmount({ refunds })).toBe(186.1)
  })
  it('is empty for an ordinary payment', () => {
    expect(paymentRefundsFromRow([])).toBeUndefined()
    expect(paymentRefundsFromRow(undefined)).toBeUndefined()
    expect(refundedAmount({})).toBe(0)
  })
})

it('reads a refund row in rupees, newest invoice first', () => {
  const refund = refundFromRow({
    id: 'r1',
    number: 'REF00000001',
    amount: 500000,
    taxable_value: 423729,
    cgst: 38136,
    sgst: 38135,
    grand_total: 500000,
    refund_date: '2026-12-30',
    method: 'UPI',
    transaction_id: null,
    reason: 'Moved away',
    students: [{ register_id: 1048, name: 'Asha', phone: '9', course: 'Full Stack' }],
    refund_items: [
      { taxable_value: 1, cgst: 0, sgst: 0, gst_rate: '18', payments: { invoice: 'INV1', payment_date: '2026-11-01' } },
      { taxable_value: 2, cgst: 0, sgst: 0, gst_rate: 18, payments: { invoice: 'INV2', payment_date: '2026-12-01' } },
    ],
  })
  expect(refund).toMatchObject({ student: 'Asha', studentId: 1048, grandTotal: 5000, cgst: 381.36, sgst: 381.35 })
  expect(refund.items.map((item) => [item.invoice, item.gstRate])).toEqual([
    ['INV2', 18],
    ['INV1', 18],
  ])
  expect(refund.transactionId).toBeUndefined()
  expect(refund.cancelledAt).toBeUndefined()
})
