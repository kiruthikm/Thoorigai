import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/current-profile'
import { can } from '@/lib/auth/permissions'
import { listCertificatePage } from '@/modules/certificates/service'
import { parseListQuery } from '@/modules/shared/list-query'
import { listCourseCategories } from '@/modules/courses/service'
import { CertificatesManagerClient } from '@/modules/certificates/components/CertificatesManagerClient'

export const metadata: Metadata = { title: 'Certificates' }

export default async function CertificatesPage({ searchParams }: PageProps<'/certificates'>) {
  const profile = await requirePermission('certificates', 'read')
  const params = await searchParams
  const query = parseListQuery(params)
  const categoryId = typeof params.categoryId === 'string' && params.categoryId ? params.categoryId : undefined
  const course = typeof params.course === 'string' && params.course ? params.course : undefined

  const [result, categories] = await Promise.all([
    listCertificatePage({ ...query, search: query.search, categoryId, course }),
    listCourseCategories(),
  ])

  return (
    <CertificatesManagerClient
      certificates={result.data}
      totalCount={result.totalCount}
      page={query.page}
      pageSize={query.pageSize}
      search={query.search}
      sort={query.sort || 'issue_date'}
      direction={query.direction || 'desc'}
      categoryId={categoryId}
      course={course}
      categories={categories}
      canRevoke={can(profile.role, 'certificates', 'update')}
    />
  )
}
