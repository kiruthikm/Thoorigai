import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
// The handler is called directly: signing in, CSRF and rate limits are covered by the withApi tests. What the route
// declares (who may call it, the body) is kept on the handler to be checked here.
vi.mock('@/lib/http/handler', () => ({
  withApi: (options: unknown, handler: (context: unknown) => unknown) => Object.assign(handler, { options }),
}))
vi.mock('@/lib/server-data', () => ({ listCertificates: vi.fn() }))
vi.mock('@/lib/verification/invalidate', () => ({ forgetCachedCredentials: vi.fn() }))

import { PUT } from '@/app/api/certificates/route'
import { forgetCachedCredentials } from '@/lib/verification/invalidate'

type Body = { safeParse: (value: unknown) => { success: boolean; data?: any; error?: any } }
const route = PUT as unknown as ((context: unknown) => Promise<Response>) & { options: { roles: string[]; body: Body } }

const ID = '11111111-1111-4111-8111-111111111111'
const input = {
  id: ID,
  studentName: 'SAMPLE INTERN',
  courseName: ' Full Stack Python ',
  duration: '2-week',
  startDate: '2026-12-01',
  endDate: '2026-12-15',
  issueDate: '2026-12-16',
  skills: ['Python', 'SQL'],
  directorName: 'A Director',
  trainerName: '',
}
const row = {
  id: ID,
  certificate_id: 'TAI-PS-2026-0001',
  student_id: 'st-1',
  student_register_id: 7,
  course_name: 'Web',
  course_title: 'Full Stack Python',
  student_name: 'Sample Intern',
  start_date: '2026-12-01',
  end_date: '2026-12-15',
  issue_date: '2026-12-16',
  skills: ['Python', 'SQL'],
  studio: 'product',
  program_type: 'internship',
  duration_label: '2-week',
}

const rpc = vi.fn()
const put = async (value: unknown = input) => {
  const parsed = route.options.body.safeParse(value)
  if (!parsed.success) throw new Error(parsed.error.issues[0].message)
  return route({ body: parsed.data, supabase: { rpc } })
}

beforeEach(() => {
  vi.clearAllMocks()
  rpc.mockResolvedValue({ data: row, error: null })
})

describe('PUT /api/certificates', () => {
  it('is for admins only', () => {
    expect(route.options.roles).toEqual(['admin'])
  })

  it('saves every printed detail and returns the certificate as it now reads', async () => {
    const response = await put()
    expect(response.status).toBe(200)
    expect(rpc).toHaveBeenCalledWith('update_certificate', {
      p_certificate_uuid: ID,
      p_student_name: 'Sample Intern',
      p_course_title: 'Full Stack Python',
      p_duration: '2-week',
      p_start_date: '2026-12-01',
      p_end_date: '2026-12-15',
      p_issue_date: '2026-12-16',
      p_skills: ['Python', 'SQL'],
      p_director_name: 'A Director',
      p_trainer_name: null,
    })
    expect((await response.json()).data).toMatchObject({
      certificateId: 'TAI-PS-2026-0001',
      studentName: 'Sample Intern',
      courseTitle: 'Full Stack Python',
      duration: '2-week',
    })
  })

  it('clears the public page, so a scanned QR code shows the change at once', async () => {
    await put()
    expect(forgetCachedCredentials).toHaveBeenCalledTimes(1)
  })

  it('explains what the database refuses, and leaves the public page alone', async () => {
    for (const [message, code, status, text] of [
      ['CERTIFICATE_REVOKED', 'P0001', 409, 'revoked'],
      ['CERTIFICATE_NOT_FOUND', 'P0002', 404, 'not found'],
      ['CERTIFICATE_DATES_INVALID', '22023', 400, 'Check the dates'],
      ['Only admins can change an issued certificate', '42501', 403, 'Admin access'],
    ] as const) {
      rpc.mockResolvedValueOnce({ data: null, error: { message, code } })
      const response = await put()
      expect(response.status).toBe(status)
      expect((await response.json()).error.message).toContain(text)
    }
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'connection lost', code: '08006' } })
    await expect(put()).rejects.toMatchObject({ message: 'connection lost' })
    expect(forgetCachedCredentials).not.toHaveBeenCalled()
  })

  it('refuses a body that could not be printed', async () => {
    for (const [change, text] of [
      [{ studentName: '  ' }, 'Enter the student name.'],
      [{ courseName: '' }, 'Enter the name to print.'],
      [{ skills: ['x'.repeat(61)] }, '60 characters'],
      [{ issueDate: '2006-12-16' }, 'before 2020'],
      [{ issueDate: '' }, 'valid date'],
    ] as const) {
      await expect(put({ ...input, ...change })).rejects.toThrow(text)
    }
    expect(rpc).not.toHaveBeenCalled()
  })
})
