import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Role } from '@/lib/types'
import { can, rolesFor, type Action, type Resource } from '@/lib/auth/permissions'

const state = vi.hoisted(() => ({ role: 'admin' as Role, certificateId: null as string | null }))

class Redirected extends Error {}

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('not found')
  },
  redirect: (path: string) => {
    throw new Redirected(path)
  },
}))
vi.mock('@/lib/auth/current-profile', () => ({
  // The real guard sends anyone without the permission to the "no access" page.
  requirePermission: async (resource: Resource, action: Action) => {
    if (!can(state.role, resource, action)) throw new Redirected(`/no-access?section=${resource}&action=${action}`)
    return { role: state.role }
  },
}))
vi.mock('@/modules/students/service', () => ({
  getStudentDetail: async () => ({ student: { registerId: 7 }, courseCertificateId: state.certificateId }),
}))
vi.mock('@/modules/certificates/service', () => ({
  getCertificateCourse: async () => ({ studio: 'learning', programType: 'course', title: 'Web', duration: '3-month' }),
  getCertificateDetail: async () => ({
    certificate: { certificateId: 'TAI-PS-2027-0001' },
    student: { registerId: 7 },
  }),
}))
vi.mock('@/modules/certificates/components/CertificatePrintDynamic', () => ({
  CertificatePrintDynamic: () => null,
}))

const { default: NewCertificatePage } = await import('@/app/(dashboard)/students/[registerId]/certificate/page')
const { default: CertificateDetailPage } = await import('@/app/(dashboard)/certificates/[certificateId]/page')
const open = () => NewCertificatePage({ params: Promise.resolve({ registerId: '7' }) } as never)

describe('issue certificate page', () => {
  beforeEach(() => {
    state.role = 'admin'
    state.certificateId = null
  })

  it('opens for everyone the certificates API lets issue one (admins and moderators)', async () => {
    expect(rolesFor('certificates', 'create')).toEqual(['admin', 'moderator'])
    for (const role of rolesFor('certificates', 'create')) {
      state.role = role
      await expect(open()).resolves.toBeTruthy()
    }
  })

  it('sends staff back to the dashboard', async () => {
    state.role = 'staff'
    await expect(open()).rejects.toBeInstanceOf(Redirected)
  })

  it('opens the certificate a student already has instead of a second one that could not be saved', async () => {
    state.certificateId = 'TAI-PS-2027-0001'
    await expect(open()).rejects.toThrow('/certificates/TAI-PS-2027-0001')
  })
})

describe('who may change an issued certificate', () => {
  it('lets admins, and nobody else', async () => {
    for (const [role, canEdit] of [
      ['admin', true],
      ['moderator', false],
    ] as const) {
      state.role = role
      state.certificateId = null
      const issuePage = (await open()) as { props: { canEditIssued: boolean } }
      const page = (await CertificateDetailPage({
        params: Promise.resolve({ certificateId: 'TAI-PS-2027-0001' }),
      })) as { props: { canEditIssued: boolean } }
      expect([role, issuePage.props.canEditIssued, page.props.canEditIssued]).toEqual([role, canEdit, canEdit])
    }
  })
})
