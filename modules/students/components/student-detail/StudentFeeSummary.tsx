import type { Payment, Refund, Student } from '@/lib/types'
import { ArrowRight, CheckCircle2, CircleDollarSign, FileCheck2 } from 'lucide-react'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import { exactMoney, money } from '@/lib/formatters'
import { PaymentsTable } from '@/components/shared/PaymentsTable'
import { formatIndiaDate } from '@/lib/dates'
import { percentageOfRupees } from '@/lib/money'
import { refundHref } from '@/lib/refunds'
import { FeeSplitBar } from '../FeeBar'
import { hasDropped, isOnHold, isStudying } from '@/lib/study-status'

export function StudentFeeSummary({
  student,
  history,
  refunds = [],
  balance,
  gstRate,
  isStaff,
  canRecordPayment,
  onCertificate,
  certificateId,
}: {
  student: Student
  /** This student's payments. */
  history: Payment[]
  /** Money given back to them, newest first. */
  refunds?: Refund[]
  balance: number
  gstRate: number
  isStaff: boolean
  canRecordPayment: boolean
  onCertificate: () => void
  /** The certificate already issued for the current course, if any. */
  certificateId?: string | null
}) {
  const studying = isStudying(student)
  const refunded = refunds.filter((r) => !r.cancelledAt).reduce((sum, r) => sum + r.grandTotal, 0)
  const owedLabel = studying
    ? 'Outstanding dues'
    : isOnHold(student)
      ? 'Balance, on hold'
      : 'Unpaid, not being collected'
  return (
    <section aria-labelledby="section-fees-heading" className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80">
            <CircleDollarSign size={20} />
          </div>
          <div>
            <h2 id="section-fees-heading" className="text-base font-bold text-slate-900 tracking-tight">
              Fees & payments
            </h2>
            <p className="text-xs text-slate-500">Balance, installments and tax invoices</p>
          </div>
        </div>
      </div>

      {/* Fee Summary Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Balance Hero Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Account balance
                </span>
                <h3 className="text-sm font-bold text-slate-900">Fee status</h3>
              </div>
            </div>

            <div className="py-4 text-center">
              <span className="text-xs uppercase tracking-wider font-semibold text-slate-500 block mb-1">
                {balance === 0 ? 'All fees cleared' : owedLabel}
              </span>
              <div
                className={`text-3xl font-extrabold ${balance === 0 ? 'text-emerald-600' : studying ? 'text-amber-600' : 'text-slate-500'}`}
              >
                {money(balance)}
              </div>

              <div className="mt-4 px-2">
                <FeeSplitBar total={student.total} paid={student.paid} />
                <div className="flex justify-between items-center text-xs text-slate-500 mt-2 font-medium">
                  <span>
                    Paid: <strong className="text-slate-900">{money(student.paid)}</strong>
                  </span>
                  <span>
                    Total: <strong className="text-slate-900">{money(student.total)}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Billing Info & Action Card */}
        <div className="p-5 rounded-2xl bg-white border border-slate-200/90 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">Ledger</span>
                <h3 className="text-sm font-bold text-slate-900">Summary</h3>
              </div>
              <span className="text-xs font-semibold text-slate-700">GST {gstRate}%</span>
            </div>

            <div className="py-3 text-xs space-y-2.5 text-slate-600">
              <div className="flex justify-between">
                <span>Course</span>
                <strong className="text-slate-900 font-semibold">{student.course}</strong>
              </div>
              <div className="flex justify-between">
                <span>Payments recorded</span>
                <strong className="text-slate-900 font-semibold">
                  {history.length} installment{history.length === 1 ? '' : 's'}
                </strong>
              </div>
              {refunded > 0 && (
                <div className="flex justify-between">
                  <span>Refunded</span>
                  <strong className="text-slate-900 font-semibold">{exactMoney(refunded)}</strong>
                </div>
              )}
              <div className="flex justify-between">
                <span>Settled</span>
                <strong className="text-emerald-700 font-semibold">
                  {percentageOfRupees(student.paid, student.total)}%
                </strong>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100">
            {canRecordPayment && balance > 0 ? (
              <Link
                href={`/invoices/record?studentId=${student.registerId}`}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-emerald-800 bg-white border border-emerald-300 hover:bg-emerald-50 transition-colors"
              >
                <CircleDollarSign size={16} />
                <span>Record a payment{hasDropped(student) ? '' : ` (${money(balance)} due)`}</span>
                <ArrowRight size={14} className="ml-1" />
              </Link>
            ) : balance === 0 ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-emerald-50/80 p-3 rounded-xl border border-emerald-200">
                <div className="flex items-center gap-2 flex-wrap text-emerald-800 text-xs font-semibold">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                  <span>Settled in full</span>
                  {(certificateId || studying) && (
                    <>
                      <span className="text-emerald-400 font-normal">•</span>
                      <span className="text-emerald-700 font-medium">
                        {certificateId ? `Certificate ${certificateId} issued` : 'Eligible for a certificate'}
                      </span>
                    </>
                  )}
                </div>
                {certificateId ? (
                  <Link
                    href={`/certificates/${encodeURIComponent(certificateId)}`}
                    className={buttonVariants({
                      variant: 'default',
                      size: 'sm',
                      className: 'text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shrink-0 shadow-xs',
                    })}
                  >
                    <FileCheck2 size={14} className="mr-1.5" />
                    View certificate
                  </Link>
                ) : studying ? (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={onCertificate}
                    className="text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white shrink-0 shadow-xs"
                  >
                    <FileCheck2 size={14} className="mr-1.5" />
                    Generate certificate
                  </Button>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-slate-500">No actions needed.</p>
            )}
          </div>
        </div>
      </div>

      {/* Payment History Table */}
      <div className="panel mt-4">
        <div className="panel-header">
          <div>
            <h2>Payment history</h2>
            <p>
              {history.length} payment{history.length === 1 ? '' : 's'} · First to last
            </p>
          </div>
        </div>
        <PaymentsTable payments={history} />
      </div>

      {refunds.length > 0 && (
        <div className="panel mt-4">
          <div className="panel-header">
            <div>
              <h2>Refunds</h2>
            </div>
          </div>
          <ul className="divide-y divide-[var(--border)] px-5 pb-2 text-xs">
            {refunds.map((refund) => (
              <li key={refund.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
                <Link
                  href={refundHref(refund.number)}
                  className="inline-flex min-h-[28px] items-center font-mono font-semibold text-[var(--g1)] hover:underline"
                >
                  {refund.number}
                </Link>
                <span className="text-[var(--mute)]">
                  {formatIndiaDate(refund.refundDate)} · {refund.method}
                </span>
                <span className="ml-auto font-bold text-[var(--text)]">
                  {refund.cancelledAt ? (
                    <>
                      <s className="text-[var(--mute)]">{exactMoney(refund.grandTotal)}</s>{' '}
                      <span className="text-[var(--danger)]">Cancelled</span>
                    </>
                  ) : (
                    exactMoney(refund.grandTotal)
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
