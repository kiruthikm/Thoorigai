import { z } from 'zod'
import { addDaysIso, indiaToday } from '@/lib/dates'
import { isoDateSchema, studentSchema, studentUpdateSchema } from '@/lib/validation'

export const createStudentSchema = studentSchema
export type CreateStudentInput = ReturnType<typeof createStudentSchema.parse>

export const updateStudentSchema = studentUpdateSchema
export type StudentUpdateInput = z.infer<typeof updateStudentSchema>

export const studentRegisterIdQuerySchema = z.object({
  registerId: z.coerce.number().int().positive(),
})

/** Tomorrow at the latest: someone who came today can say their time away starts the next day. */
const firstDayAway = isoDateSchema.refine((value) => value <= addDaysIso(indiaToday(), 1), {
  message: 'The first day away can be tomorrow at the latest.',
})
const breakReason = z.string().trim().max(500, 'Keep the reason under 500 characters.')

/** POST /api/students/status: put a student on hold, change the hold, mark them as dropped out, or resume them. */
export const studyStatusSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('hold'),
    startedOn: firstDayAway,
    expectedReturnOn: isoDateSchema.nullish(),
    reason: breakReason.optional(),
  }),
  z.object({
    action: z.literal('change'),
    expectedReturnOn: isoDateSchema.nullish(),
    reason: breakReason.optional(),
  }),
  z.object({
    action: z.literal('drop'),
    startedOn: firstDayAway,
    reason: breakReason.min(3, 'Say why the student left.'),
  }),
  z.object({ action: z.literal('resume'), backOn: isoDateSchema }),
])
export type StudyStatusInput = z.infer<typeof studyStatusSchema>
