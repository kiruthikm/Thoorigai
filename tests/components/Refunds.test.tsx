// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Refund, Student } from '@/lib/types'
import { indiaToday } from '@/lib/dates'

vi.mock('@/lib/brand', () => ({
  brand: {
    legalName: 'Test Academy LLP',
    displayName: 'Test Academy',
    shortName: 'Test',
    tagline: 'Learn',
    address: '1 Test Street',
    phone: '9000000000',
    logoPath: '/logo.png',
  },
}))
const push = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push }) }))

import { RefundDialog } from '@/modules/students/components/student-detail/RefundDialog'
import { AwayNotice } from '@/modules/students/components/student-detail/AwayNotice'
import { RefundCopy } from '@/modules/payments/components/RefundCopy'

const student: Student = {
  registerId: 1048,
  name: 'Asha Devi',
  course: 'Full Stack',
  batch: 'Morning',
  total: 10000,
  paid: 4000,
  phone: '9000000000',
  status: 'Pending',
  studyStatus: 'dropped',
  awaySince: '2026-12-20',
}
const fetchMock = vi.fn()
const call = (n = 0) => ({ url: fetchMock.mock.calls[n][0], init: fetchMock.mock.calls[n][1] })

describe('RefundDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockImplementation(async () => Response.json({ data: { number: 'REF00000007' } }, { status: 201 }))
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('fills in everything they paid, asks why, and opens the receipt', async () => {
    render(<RefundDialog student={student} method="Cash" onClose={vi.fn()} />)
    expect(screen.getByLabelText(/Amount to give back/)).toHaveValue(4000)
    expect(screen.getByLabelText('Refunded by')).toHaveValue('Cash')
    expect(screen.queryByLabelText(/Transaction ID/)).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Record refund' }))
    expect(fetchMock).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('Reason'), 'Moved away')
    await userEvent.click(screen.getByRole('button', { name: 'Record refund' }))
    await waitFor(() => expect(push).toHaveBeenCalledWith('/invoices/refund/REF00000007'))
    expect(call().url).toBe('/api/refunds')
    expect(JSON.parse(call().init.body)).toEqual({
      registerId: 1048,
      amount: 4000,
      method: 'Cash',
      date: indiaToday(),
      reason: 'Moved away',
    })
  })

  it('says what is kept, and sends a retry of the same details with the same key', async () => {
    fetchMock.mockImplementationOnce(async () =>
      Response.json({ error: { message: 'Please try again.' } }, { status: 500 }),
    )
    render(<RefundDialog student={student} onClose={vi.fn()} />)
    const amount = screen.getByLabelText(/Amount to give back/)
    await userEvent.clear(amount)
    await userEvent.type(amount, '1500.50')
    expect(screen.getByText(/You keep ₹2,499.50/)).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Reason'), 'Moved away')
    await userEvent.click(screen.getByRole('button', { name: 'Record refund' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Please try again.')
    await userEvent.click(screen.getByRole('button', { name: 'Record refund' }))
    await waitFor(() => expect(push).toHaveBeenCalled())
    expect(call(1).init.headers['Idempotency-Key']).toBe(call(0).init.headers['Idempotency-Key'])
  })
})

describe('AwayNotice', () => {
  afterEach(cleanup)
  it('offers a refund, or says why there is none', async () => {
    const onRefund = vi.fn()
    const { rerender } = render(<AwayNotice student={student} canDrop onAction={vi.fn()} onRefund={onRefund} />)
    await userEvent.click(screen.getByRole('button', { name: 'Refund' }))
    expect(onRefund).toHaveBeenCalled()
    rerender(<AwayNotice student={student} canDrop onAction={vi.fn()} noRefund="No refund: 3 classes were held." />)
    expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull()
    expect(screen.getByText('No refund: 3 classes were held.')).toBeInTheDocument()
  })
})

describe('RefundCopy', () => {
  afterEach(cleanup)
  const refund: Refund = {
    id: 'r1',
    number: 'REF00000007',
    student: 'Asha Devi',
    studentId: 1048,
    amount: 5000,
    taxableValue: 4237.29,
    cgst: 381.36,
    sgst: 381.35,
    grandTotal: 5000,
    refundDate: '2026-12-30',
    method: 'UPI',
    reason: 'Family problem',
    items: [
      {
        invoice: 'INV00000003',
        paymentDate: '2026-12-10',
        taxableValue: 2542.37,
        cgst: 228.82,
        sgst: 228.81,
        gstRate: 18,
      },
      {
        invoice: 'INV00000002',
        paymentDate: '2026-11-10',
        taxableValue: 1694.92,
        cgst: 152.54,
        sgst: 152.54,
        gstRate: 18,
      },
    ],
  }
  it('lists each invoice and the GST taken back, and keeps the reason off the paper', () => {
    render(<RefundCopy refund={refund} gstin="33ABC" qrCode={null} copy="Customer Copy" />)
    expect(screen.getByRole('heading', { name: 'REFUND RECEIPT - REF00000007' })).toBeInTheDocument()
    expect(screen.getByText(/invoice INV00000003 \(10 Dec 2026\)/)).toBeInTheDocument()
    expect(screen.getByText(/invoice INV00000002/)).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /CGST \(9%\) ₹381.36/ })).toBeInTheDocument()
    expect(screen.getByRole('row', { name: /Total refunded ₹5,000.00/ })).toBeInTheDocument()
    expect(screen.queryByText(/Family problem/)).toBeNull()
  })
  it('is stamped once cancelled', () => {
    render(
      <RefundCopy refund={{ ...refund, cancelledAt: '2026-12-31' }} gstin={null} qrCode={null} copy="Office Copy" />,
    )
    expect(screen.getByLabelText('This refund is cancelled')).toBeInTheDocument()
  })
})
