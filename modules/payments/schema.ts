import { z } from 'zod'
import { rupeesToPaise } from '@/lib/money'
import { paymentDateSchema, paymentMethodSchema, paymentSchema } from '@/lib/validation'

export const recordPaymentSchema = paymentSchema
export const idempotencyKeySchema = z.string().trim().min(1).max(200)
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>

export const cancelPaymentSchema = z.object({
  paymentId: z.string().trim().min(1).max(100),
  reason: z.string().trim().min(3, { message: 'Give a reason of at least 3 characters.' }).max(500),
})
export type CancelPaymentInput = z.infer<typeof cancelPaymentSchema>

export const refundSchema = z.object({
  registerId: z.number().int().positive(),
  /** Rupees. */
  amount: z
    .number()
    .positive({ message: 'Enter the amount to refund.' })
    .refine((value) => rupeesToPaise(value) >= 1, { message: 'Enter the amount to refund.' }),
  method: paymentMethodSchema,
  date: paymentDateSchema.optional(),
  transactionId: z.string().trim().max(100, { message: 'The reference can be up to 100 characters.' }).optional(),
  reason: z.string().trim().min(3, { message: 'Give a reason of at least 3 characters.' }).max(500),
})
export type RefundInput = z.infer<typeof refundSchema>

export const cancelRefundSchema = z.object({
  refundId: z.uuid(),
  reason: z.string().trim().min(3, { message: 'Give a reason of at least 3 characters.' }).max(500),
})
export type CancelRefundInput = z.infer<typeof cancelRefundSchema>
