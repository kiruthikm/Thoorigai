import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  role: 'moderator',
  rpc: vi.fn(),
  notify: vi.fn(),
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock('@/lib/auth/current-profile', () => ({ getCurrentProfile: async () => ({ id: 'me', role: mocks.role }) }))
vi.mock('@/modules/notifications/service', () => ({ createNotification: mocks.notify }))

import { cancelRefund, createRefund } from './refunds'
import { refundSchema } from './schema'
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/lib/http/errors'

const input = refundSchema.parse({ registerId: 1048, amount: 2500.5, method: 'gpay', reason: ' Moved away ' })
const fails = (message: string, code = 'P0001') => mocks.rpc.mockResolvedValue({ data: null, error: { message, code } })

describe('refunds', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.role = 'moderator'
    mocks.rpc.mockResolvedValue({
      data: { refund: { id: 'r1', number: 'REF00000001', grand_total: 250050 }, student_name: 'Asha' },
      error: null,
    })
  })

  it('sends paise and tells the admins', async () => {
    await expect(createRefund(input, 'key-1')).resolves.toEqual({ number: 'REF00000001' })
    expect(mocks.rpc).toHaveBeenCalledWith(
      'refund_student',
      expect.objectContaining({
        p_register_id: 1048,
        p_amount: 250050,
        p_method: 'UPI',
        p_reason: 'Moved away',
        p_transaction_id: '',
        p_idempotency_key: 'key-1',
      }),
    )
    expect(mocks.notify).toHaveBeenCalledWith(
      expect.objectContaining({ recipientRole: 'admin', link: '/invoices/refund/REF00000001' }),
      'me',
    )
  })

  it('needs a key, and the right role for each step', async () => {
    await expect(createRefund(input, null)).rejects.toBeInstanceOf(ValidationError)
    await expect(cancelRefund({ refundId: 'r1', reason: 'Typed twice' })).rejects.toBeInstanceOf(ForbiddenError)
    mocks.role = 'staff'
    await expect(createRefund(input, 'key-1')).rejects.toBeInstanceOf(ForbiddenError)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it.each([
    ['REFUND_CLASSES_HELD: 1 classes were held', ConflictError, /^No refund: 1 class was held/],
    ['REFUND_CLASSES_HELD: 12 classes were held', ConflictError, /^No refund: 12 classes were held/],
    ['REFUND_NOT_DROPPED', ConflictError, /dropped out/],
    ['REFUND_EXCEEDS_PAID', ValidationError, /more than the student has paid/],
    ['REFUND_BEFORE_PAYMENT', ValidationError, /before the payment/],
    ['REFUND_DATE_IN_FUTURE', ValidationError, /future/],
    ['CERTIFICATE_ISSUED', ConflictError, /certificate/],
    ['STUDENT_NOT_FOUND', NotFoundError, /Student not found/],
  ])('explains %s', async (message, type, words) => {
    fails(message)
    const error = await createRefund(input, 'key-1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(type)
    expect((error as Error).message).toMatch(words)
    expect(mocks.notify).not.toHaveBeenCalled()
  })

  it('lets an admin cancel one, unless they paid again', async () => {
    mocks.role = 'admin'
    await expect(cancelRefund({ refundId: 'r1', reason: 'Typed twice' })).resolves.toEqual({
      cancelled: true,
      number: 'REF00000001',
    })
    fails('REFUND_CANCEL_EXCEEDS_FEE')
    await expect(cancelRefund({ refundId: 'r1', reason: 'Typed twice' })).rejects.toBeInstanceOf(ConflictError)
  })

  it('refuses a refund with no reason or amount', () => {
    expect(refundSchema.safeParse({ ...input, reason: ' x ' }).success).toBe(false)
    expect(refundSchema.safeParse({ ...input, amount: 0 }).success).toBe(false)
    expect(refundSchema.safeParse({ ...input, method: 'Split' }).success).toBe(false)
  })
})
