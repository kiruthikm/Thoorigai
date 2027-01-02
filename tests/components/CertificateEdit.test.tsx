// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { CertificatePrint } from '@/modules/certificates/components/CertificatePrint'
import type { CertificateRecord, Student } from '@/lib/types'

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/lib/brand', () => ({
  brand: { legalName: 'Test Academy', verifyBaseUrl: 'https://verify.example.test', logoPath: '/logo.png' },
}))
vi.mock('qrcode', () => ({ default: { toDataURL: async (url: string) => `data:qr,${url}` } }))

const student = {
  id: 'st-1',
  registerId: 7,
  name: 'Sample Intern',
  course: 'Web',
  batch: '2026-12-01',
  batchStartDate: '2026-12-01',
  batchEndDate: '2026-12-15',
  total: 1500,
  paid: 1500,
  phone: '9876543210',
  status: 'Fully Paid',
} as Student

const record: CertificateRecord = {
  id: '11111111-1111-4111-8111-111111111111',
  certificateId: 'TAI-PS-2026-0001',
  studentRegisterId: 7,
  studentName: 'Sample Intern',
  courseName: 'Web',
  courseTitle: 'Full Stack Python',
  duration: '4-week',
  startDate: '2026-12-01',
  endDate: '2026-12-15',
  issueDate: '2026-12-16',
  skills: ['Old skill'],
  directorName: 'A Director',
  trainerName: 'A Mentor',
  studio: 'product',
  programType: 'internship',
  verificationCode: 'CODE-1',
}

/** What the server answers to the next save; the form's own details come back as saved. */
let answer: (sent: Record<string, any>) => Response
const saves = () =>
  vi
    .mocked(fetch)
    .mock.calls.filter(([url]) => url === '/api/certificates')
    .map(([, init]) => ({ method: init!.method, body: JSON.parse(String(init!.body)) }))
const saved = (sent: Record<string, any>, extra: Partial<CertificateRecord> = {}) => {
  const { id: _id, courseName, ...details } = sent
  return Response.json({
    data: { ...record, verificationCode: undefined, ...details, courseTitle: courseName, ...extra },
  })
}
const print = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  answer = (sent) => saved(sent)
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  )
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) =>
      url === '/api/certificates' ? answer(JSON.parse(String(init!.body))) : Response.json({ data: [] }),
    ),
  )
  vi.stubGlobal('print', print)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const edit = (props: Partial<Parameters<typeof CertificatePrint>[0]> = {}) => {
  const onBack = vi.fn()
  render(<CertificatePrint student={student} certificateRecord={record} canEditIssued onBack={onBack} {...props} />)
  return { user: userEvent.setup(), onBack }
}
const button = (name: string) => screen.getByRole('button', { name })
const skills = () => screen.getByLabelText('One per line')
const paper = () => document.querySelector('.cert-print-root')!

describe('changing an issued certificate', () => {
  it('saves the changes to the same certificate', async () => {
    const { user } = edit()
    expect(button('Save changes')).toBeDisabled()
    await user.clear(skills())
    await user.type(skills(), 'Python Programming{Enter}{Enter} SQL Databases ')
    await user.clear(screen.getByLabelText('Duration'))
    await user.click(button('Save changes'))

    expect(await screen.findByText('Changes saved.')).toBeInTheDocument()
    expect(saves()).toEqual([
      {
        method: 'PUT',
        body: {
          id: record.id,
          studentName: 'Sample Intern',
          courseName: 'Full Stack Python',
          duration: '',
          startDate: '2026-12-01',
          endDate: '2026-12-15',
          issueDate: '2026-12-16',
          skills: ['Python Programming', 'SQL Databases'],
          directorName: 'A Director',
          trainerName: 'A Mentor',
        },
      },
    ])
    expect(button('Save changes')).toBeDisabled()
    expect(screen.getByLabelText('Certificate ID')).toHaveValue('TAI-PS-2026-0001')
    // Going back and opening it again must not show the old details.
    expect(router.refresh).toHaveBeenCalled()
  })

  it('can be saved more than once, and keeps its QR code', async () => {
    const { user } = edit()
    await user.type(skills(), '{Enter}Second')
    await user.click(button('Save changes'))
    await screen.findByText('Changes saved.')
    await user.type(skills(), '{Enter}Third')
    await user.click(button('Save changes'))
    await waitFor(() => expect(saves()).toHaveLength(2))
    expect(saves()[1]).toMatchObject({ method: 'PUT', body: { skills: ['Old skill', 'Second', 'Third'] } })
    await waitFor(() =>
      expect(screen.getAllByAltText('Scan to verify this certificate')[0]).toHaveAttribute(
        'src',
        'data:qr,https://verify.example.test/verify/CODE-1',
      ),
    )
  })

  it('keeps what was typed when a save is refused, and says why', async () => {
    const { user } = edit()
    answer = () =>
      Response.json(
        {
          error: {
            message: 'Invalid request body.',
            details: [{ path: 'skills.0', message: 'Keep each skill short.' }],
          },
        },
        { status: 400 },
      )
    await user.type(skills(), ' typed')
    await user.click(button('Save changes'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Save failed: Keep each skill short.')
    expect(skills()).toHaveValue('Old skill typed')
    expect(button('Save changes')).toBeEnabled()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it('does not say saved when the answer is not a certificate', async () => {
    const { user } = edit()
    answer = () => new Response('<html>gateway</html>', { status: 200 })
    await user.type(skills(), ' typed')
    await user.click(button('Save changes'))
    expect(await screen.findByRole('alert')).toHaveTextContent('did not confirm the save')
    expect(screen.queryByText('Changes saved.')).not.toBeInTheDocument()
  })

  it('puts the saved details back with Undo changes', async () => {
    const { user } = edit()
    await user.type(screen.getByLabelText(/^Name on certificate/), ' X')
    await user.click(button('Undo changes'))
    expect(screen.getByLabelText(/^Name on certificate/)).toHaveValue('Full Stack Python')
    expect(saves()).toHaveLength(0)
  })

  it('prints only what is on record: changes are saved first', async () => {
    const { user } = edit()
    await user.click(button('Print'))
    expect(print).toHaveBeenCalledTimes(1)
    expect(saves()).toHaveLength(0)

    await user.type(screen.getByLabelText(/^Name on certificate/), ' Development')
    expect(paper()).not.toHaveTextContent('Full Stack Python Development')
    print.mockImplementationOnce(() => expect(paper()).toHaveTextContent('Full Stack Python Development'))
    await user.click(button('Save & Print'))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(2))
    expect(saves()).toHaveLength(1)
  })

  it('prints nothing when the save before printing fails', async () => {
    const { user } = edit()
    answer = () => Response.json({ error: { message: 'No.' } }, { status: 409 })
    await user.type(skills(), ' typed')
    await user.click(button('Save & Print'))
    await screen.findByRole('alert')
    expect(print).not.toHaveBeenCalled()
  })

  it('asks before leaving with unsaved changes', async () => {
    const { user, onBack } = edit()
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    await user.type(skills(), ' typed')
    await user.click(button('Back'))
    expect(onBack).not.toHaveBeenCalled()
    confirm.mockReturnValue(true)
    await user.click(button('Back'))
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('shows what is on record, not the student’s batch dates', () => {
    edit({ certificateRecord: { ...record, startDate: undefined, endDate: '2026-12-20' } })
    expect(screen.getByLabelText('Start Date')).toHaveValue('')
    expect(paper()).toHaveTextContent('on 20 Dec 2026')
  })
})

describe('the length on a certificate', () => {
  const length = () => screen.getByLabelText('Duration')
  const warning = () => screen.queryByText(/^The dates cover about/)
  const course = { studio: 'product', programType: 'internship', title: 'Web', duration: '4-week' } as const
  const draft = (changes: Partial<Student> = {}) =>
    edit({ certificateRecord: undefined, course, student: { ...student, ...changes } })
  const setEnd = (value: string) => fireEvent.change(screen.getByLabelText(/^End Date/), { target: { value } })

  it('warns when the dates of an issued certificate contradict it, and puts it right', async () => {
    const { user } = edit()
    expect(warning()).toHaveTextContent('The dates cover about 2 weeks, but this says 4-week.')
    await user.click(button('Use 2-week'))
    expect(length()).toHaveValue('2-week')
    expect(warning()).not.toBeInTheDocument()
    await user.click(button('Save changes'))
    await screen.findByText('Changes saved.')
    expect(saves()[0].body.duration).toBe('2-week')
  })

  it('can leave the length out', async () => {
    const { user } = edit()
    await user.click(button('Leave it out'))
    expect(length()).toHaveValue('')
    expect(warning()).not.toBeInTheDocument()
  })

  it('never changes the length of an issued certificate by itself', () => {
    edit({ certificateRecord: { ...record, duration: '2-week' } })
    expect(warning()).not.toBeInTheDocument()
    setEnd('2026-12-29')
    expect(length()).toHaveValue('2-week')
    expect(warning()).toHaveTextContent('The dates cover about 4 weeks, but this says 2-week.')
  })

  it('is quiet when it cannot be changed or is not printed', () => {
    edit({ canEditIssued: false })
    expect(warning()).not.toBeInTheDocument()
    cleanup()
    edit({ certificateRecord: { ...record, revokedAt: '2026-12-20T00:00:00Z' } })
    expect(warning()).not.toBeInTheDocument()
    cleanup()
    // Issued before studios: no length on the paper, and no field for it.
    edit({ certificateRecord: { ...record, studio: undefined, programType: undefined } })
    expect(warning()).not.toBeInTheDocument()
  })

  it('starts a new certificate with the length of the course', () => {
    draft({ batchEndDate: '2026-12-29' })
    expect(length()).toHaveValue('4-week')
    expect(length()).toHaveAccessibleDescription('')
  })

  it('starts a short internship with its real length, and follows the dates until a length is typed', async () => {
    const { user } = draft({ batchEndManual: true })
    expect(length()).toHaveValue('2-week')
    expect(length()).toHaveAccessibleDescription('From the dates. The course is 4 weeks.')
    setEnd('2026-12-22')
    expect(length()).toHaveValue('3-week')
    setEnd('2026-12-29')
    expect(length()).toHaveValue('4-week')

    await user.clear(length())
    await user.type(length(), '4-week')
    setEnd('2026-12-15')
    expect(length()).toHaveValue('4-week')
    expect(warning()).toBeInTheDocument()

    await user.click(button('Reset Form'))
    expect(length()).toHaveValue('2-week')
  })

  it('leaves the length out when a break made the course run longer', () => {
    draft({ batchEndDate: '2027-01-15' })
    expect(length()).toHaveValue('')
    expect(length()).toHaveAccessibleDescription('Left out: the dates run longer than the 4-week course.')
  })
})

describe('certificates that cannot be changed', () => {
  it('lets a moderator look and print only', async () => {
    const { user } = edit({ canEditIssued: false })
    expect(skills()).toBeDisabled()
    expect(screen.getByText('This certificate is issued. Only an admin can change it.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save|Undo/ })).not.toBeInTheDocument()
    await user.click(button('Print'))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('locks a revoked certificate for an admin too', () => {
    edit({ certificateRecord: { ...record, revokedAt: '2026-12-20T00:00:00Z' } })
    expect(skills()).toBeDisabled()
    expect(screen.getByText('This certificate was revoked and can no longer be changed.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Save/ })).not.toBeInTheDocument()
  })
})

describe('issuing and then correcting on the same page', () => {
  const course = { studio: 'product', programType: 'internship', title: 'Web', duration: '4-week' } as const

  it('issues once, shows the real number, then saves a correction to it', async () => {
    const { user } = edit({ certificateRecord: undefined, course })
    answer = (sent) => saved(sent, { verificationCode: 'CODE-9' })
    expect(screen.getByLabelText(/^Student Name/)).toHaveAttribute('readonly')
    await user.click(button('Save Certificate'))
    expect(await screen.findByText('Certificate saved to records.')).toBeInTheDocument()
    expect(screen.getByLabelText('Certificate ID')).toHaveValue('TAI-PS-2026-0001')

    await user.type(skills(), '{Enter}Python')
    await user.click(button('Save changes'))
    await waitFor(() => expect(saves().map((save) => save.method)).toEqual(['POST', 'PUT']))
    expect(saves()[1].body.id).toBe(record.id)
    // Reloading the issue page would leave it in the middle of the work.
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it('prints a new certificate once its QR code is there', async () => {
    const { user } = edit({ certificateRecord: undefined, course })
    answer = (sent) => saved(sent, { verificationCode: 'CODE-9' })
    print.mockImplementationOnce(() => expect(paper().querySelector('.cert-qr img')).not.toBeNull())
    await user.click(button('Save & Print'))
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1))
  })

  it('is locked for a moderator once issued', async () => {
    const { user } = edit({ certificateRecord: undefined, course, canEditIssued: false })
    answer = (sent) => saved(sent, { verificationCode: 'CODE-9' })
    await user.click(button('Save Certificate'))
    await screen.findByText('Certificate saved to records.')
    expect(skills()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
  })
})
