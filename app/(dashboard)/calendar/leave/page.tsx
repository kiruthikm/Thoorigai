import type { Metadata } from 'next'
import { requirePermission } from '@/lib/auth/current-profile'
import { can } from '@/lib/auth/permissions'
import { indiaToday } from '@/lib/dates'
import { getLeaveRequests } from '@/modules/leave/service'
import { LeaveRequests } from '@/modules/leave/components/LeaveRequests'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Leave requests' }

export default async function LeavePage() {
  const profile = await requirePermission('leave', 'read')
  return (
    <LeaveRequests
      requests={await getLeaveRequests()}
      userId={profile.id}
      canAnswer={can(profile.role, 'leave', 'manage')}
      today={indiaToday()}
    />
  )
}
