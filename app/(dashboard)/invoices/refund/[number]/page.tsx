import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { requirePermission } from '@/lib/auth/current-profile'
import { can } from '@/lib/auth/permissions'
import { getGstSettings } from '@/modules/gst/service'
import { RefundReceipt } from '@/modules/payments/components/RefundReceipt'
import { getRefundByNumber } from '@/modules/payments/refunds'

export const metadata: Metadata = { title: 'Refund receipt' }

export default async function RefundPage({ params }: PageProps<'/invoices/refund/[number]'>) {
  const profile = await requirePermission('payments', 'read')
  const { number } = await params
  const [refund, gst] = await Promise.all([getRefundByNumber(decodeURIComponent(number)), getGstSettings()])
  if (!refund) notFound()
  return (
    <RefundReceipt refund={refund} gstin={gst?.gstin ?? null} canCancel={can(profile.role, 'payments', 'update')} />
  )
}
