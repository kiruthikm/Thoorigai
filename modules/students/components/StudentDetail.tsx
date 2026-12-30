import { useCallback, useEffect, useRef, useState } from 'react'
import { useDialog } from '@/lib/hooks/useDialog'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowLeft, FileCheck2, FileText, PauseCircle, Pencil, Printer, Trash2, X } from 'lucide-react'
import { apiErrorMessage } from '@/lib/api/error-message'
import { EditStudentModal } from './student-detail/EditStudentModal'
import { StudyStatusDialog, type StudyStatusDialogMode } from './student-detail/StudyStatusDialog'
import { AwayNotice } from './student-detail/AwayNotice'
import { RefundDialog } from './student-detail/RefundDialog'
import { classesHeldBefore } from '@/lib/refunds'
import { hasDropped, isStudying } from '@/lib/study-status'
import { indiaToday } from '@/lib/dates'
import Link from 'next/link'
import { Button, buttonVariants } from '@/components/ui/button'
import type { Course, Payment, Refund, Receipt as ReceiptType, Student, StudentBreak, Role } from '@/lib/types'
import { differenceRupees } from '@/lib/money'
import { StudentPrintDossier } from './StudentPrintDossier'
import { PaymentRecordedBanner, useRecordedPaymentNotice } from './PaymentRecordedBanner'
import type { AssessmentRecord, AttendanceRecord } from './student-detail/model'
import { StudentProfileHero } from './student-detail/StudentProfileHero'
import { StudentFeeSummary } from './student-detail/StudentFeeSummary'
import { AttendancePanel } from './student-detail/AttendancePanel'
import { AcademicsPanel } from './student-detail/AcademicsPanel'
import { can } from '@/lib/auth/permissions'

export function StudentDetail({
  student,
  breaks = [],
  payments,
  refunds = [],
  onBack,
  onPayment: _onPayment,
  onCertificate,
  gstRate = 18,
  courses,
  canRecordPayment = true,
  role = 'admin',
  attendance = [],
  assessments = [],
  certificateVerificationCode = null,
  hasCertificate = false,
  courseCertificateId = null,
  closedDays = [],
}: {
  student: Student
  /** Times the student was on hold or had dropped out, newest first. */
  breaks?: StudentBreak[]
  payments: Payment[]
  /** Money given back to the student, newest first; empty for staff. */
  refunds?: Refund[]
  onBack: () => void
  onPayment?: (amount: number, method: string, paymentType?: string) => Promise<ReceiptType | string>
  onCertificate: () => void
  gstRate?: number
  courses?: Course[]
  canRecordPayment?: boolean
  role?: Role
  attendance?: AttendanceRecord[]
  assessments?: AssessmentRecord[]
  /** Active verification code of the student's latest certificate (admin only). */
  certificateVerificationCode?: string | null
  /** The student holds a certificate that has not been revoked. */
  hasCertificate?: boolean
  /** The number of the certificate already issued for the student's current course. */
  courseCertificateId?: string | null
  /** The days the calendar closes student classes (YYYY-MM-DD). */
  closedDays?: string[]
}) {
  const isStaff = !can(role, 'payments', 'read') || Boolean(student.moneyHidden)
  const balance = differenceRupees(student.total, student.paid)
  // Payments arrive newest first; the history reads from the first instalment to the last.
  const history = payments.filter((p) => p.studentId === student.registerId).reverse()

  // The "payment recorded" banner, when sent here from /invoices/record.
  const recordedNotice = useRecordedPaymentNotice()
  const recordedPayment = recordedNotice?.invoice
    ? history.find((p) => p.invoice === recordedNotice.invoice)
    : undefined
  const [showSuccessBanner, setShowSuccessBanner] = useState(true)

  const matchedCourse = courses?.find(
    (c) => c.name.toLowerCase().trim() === (student.course || '').toLowerCase().trim(),
  )
  const categoryName = matchedCourse?.categoryName
  const courseDuration = matchedCourse?.duration

  const router = useRouter()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [statusDialog, setStatusDialog] = useState<StudyStatusDialogMode | null>(null)
  const [refunding, setRefunding] = useState(false)
  const studying = isStudying(student)
  // Money goes back only to a student who dropped out before any class was held (the database checks it again).
  const refundable = hasDropped(student) && !isStaff && canRecordPayment && !hasCertificate && student.paid > 0
  const classesHeld = student.awaySince ? classesHeldBefore(attendance, student.awaySince) : 0
  // The database lets the same people do this: admins and moderators.
  const canDrop = role === 'admin' || role === 'moderator'
  const currentReason = breaks.find((item) => !item.endedOn)?.reason
  const canDelete = can(role, 'students', 'delete')
  const deleteStudent = async () => {
    if (
      !window.confirm(
        `Delete ${student.name} (TAI-${student.registerId})? Their attendance and scores are removed too. Students with invoices or certificates cannot be deleted.`,
      )
    )
      return
    setDeleting(true)
    try {
      const res = await fetch(`/api/students?registerId=${student.registerId}`, { method: 'DELETE' })
      if (!res.ok) throw new Error(apiErrorMessage(await res.json().catch(() => null), 'Could not delete the student.'))
      router.push('/students')
      router.refresh()
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'Could not delete the student.')
    } finally {
      setDeleting(false)
    }
  }

  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false)
  const printPreviewRef = useRef<HTMLDivElement>(null)
  const closePrintPreview = useCallback(() => setShowPrintPreviewModal(false), [])
  useDialog(showPrintPreviewModal, closePrintPreview, printPreviewRef)
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const handlePrint = () => {
    document.body.classList.add('printing-student-dossier')
    window.print()
  }

  useEffect(() => {
    const handleAfterPrint = () => {
      document.body.classList.remove('printing-student-dossier')
    }
    window.addEventListener('afterprint', handleAfterPrint)
    return () => {
      window.removeEventListener('afterprint', handleAfterPrint)
    }
  }, [])

  return (
    <>
      {/* ─── SCREEN INTERACTIVE VIEW (Hidden during print) ─── */}
      <div className="print:hidden space-y-8 pb-12">
        {/* Top Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <button
            type="button"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors cursor-pointer"
            onClick={onBack}
          >
            <ArrowLeft size={16} />
            <span>Back to Students Roster</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setEditing(true)}
              className="text-xs font-semibold shadow-xs"
              title="Edit this student's details"
            >
              <Pencil size={15} />
              <span className="ml-1.5 hidden sm:inline">Edit</span>
            </Button>
            {studying && !hasCertificate && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStatusDialog('leave')}
                className="text-xs font-semibold shadow-xs"
                title={canDrop ? 'Put this student on hold or mark them as dropped out' : 'Put this student on hold'}
              >
                <PauseCircle size={15} />
                <span className="ml-1.5 hidden sm:inline">{canDrop ? 'Hold or drop out' : 'Put on hold'}</span>
              </Button>
            )}
            {canDelete && (
              <Button
                variant="outline"
                size="sm"
                onClick={deleteStudent}
                disabled={deleting}
                className="text-xs font-semibold text-red-700 shadow-xs"
                title="Delete a student who has no invoices or certificates"
              >
                <Trash2 size={15} />
                <span className="ml-1.5 hidden sm:inline">{deleting ? 'Deleting…' : 'Delete'}</span>
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrint}
              className="text-xs font-semibold shadow-xs"
              title="Print the student record"
            >
              <Printer size={15} />
              <span className="ml-1.5 hidden sm:inline">Print Profile</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowPrintPreviewModal(true)}
              className="text-xs text-slate-700 hover:text-slate-900 shadow-xs"
              title="Preview the printable A4 student record"
            >
              <FileText size={15} />
              <span className="ml-1.5 hidden sm:inline">Preview PDF</span>
            </Button>
            {!isStaff && courseCertificateId ? (
              <Link
                href={`/certificates/${encodeURIComponent(courseCertificateId)}`}
                className={buttonVariants({
                  variant: 'default',
                  size: 'sm',
                  className: 'text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs',
                })}
              >
                <FileCheck2 size={15} />
                <span className="ml-1.5">View certificate</span>
              </Link>
            ) : !isStaff && !student.moneyHidden && studying && student.total > 0 && balance === 0 ? (
              <Button
                variant="default"
                size="sm"
                onClick={onCertificate}
                className="text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white shadow-xs"
              >
                <FileCheck2 size={15} />
                <span className="ml-1.5">Certificate</span>
              </Button>
            ) : null}
          </div>
        </div>

        {recordedNotice && showSuccessBanner && (
          <PaymentRecordedBanner
            invoice={recordedNotice.invoice}
            payment={recordedPayment}
            registerId={student.registerId}
            balance={balance}
            canRecordAnother={canRecordPayment}
            onDismiss={() => setShowSuccessBanner(false)}
          />
        )}

        <AwayNotice
          student={student}
          reason={currentReason}
          canDrop={canDrop}
          onAction={setStatusDialog}
          onRefund={refundable && classesHeld === 0 ? () => setRefunding(true) : undefined}
          noRefund={
            refundable && classesHeld > 0
              ? `No refund: ${classesHeld} ${classesHeld === 1 ? 'class was' : 'classes were'} held before they left.`
              : undefined
          }
        />

        <StudentProfileHero
          student={student}
          balance={balance}
          categoryName={categoryName}
          courseDuration={courseDuration}
          isStaff={isStaff}
          canRecordPayment={canRecordPayment}
        />

        {/* ─── FEE SUMMARY & PAYMENT HISTORY ─── */}
        {!isStaff && (
          <StudentFeeSummary
            student={student}
            history={history}
            refunds={refunds}
            balance={balance}
            gstRate={gstRate}
            isStaff={isStaff}
            canRecordPayment={canRecordPayment}
            onCertificate={onCertificate}
            certificateId={courseCertificateId}
          />
        )}

        {/* ─── CLASSROOM ATTENDANCE ─── */}
        <AttendancePanel
          student={student}
          attendance={attendance}
          breaks={breaks}
          categoryName={categoryName}
          courseDuration={courseDuration}
          closedDays={closedDays}
          canSign={can(role, 'payments', 'read')}
        />

        {/* ─── ACADEMIC ASSESSMENTS & MATERIALS ─── */}
        <AcademicsPanel student={student} assessments={assessments} />
      </div>

      {/* Outside the spaced column, whose margins would shorten the backdrop. */}
      {editing && (
        <EditStudentModal
          student={student}
          courses={courses ?? []}
          canEditFee={can(role, 'payments', 'update') && !student.moneyHidden}
          gstRate={gstRate}
          hasCertificate={hasCertificate}
          closedDays={closedDays}
          breaks={breaks}
          onClose={() => setEditing(false)}
        />
      )}

      {statusDialog && (
        <StudyStatusDialog
          student={student}
          mode={statusDialog}
          canDrop={canDrop}
          balance={isStaff ? 0 : balance}
          cameToday={attendance.some(
            (a) => a.sessionDate === indiaToday() && (a.status === 'Present' || a.status === 'Late'),
          )}
          reason={currentReason}
          closedDays={closedDays}
          onClose={() => setStatusDialog(null)}
        />
      )}

      {refunding && (
        <RefundDialog
          student={student}
          method={history.findLast((payment) => !payment.cancelledAt)?.method}
          onClose={() => setRefunding(false)}
        />
      )}

      {/* ─── OFFICIAL PRINT DOSSIER PORTAL (Directly mounted on document.body for multi-page isolation) ─── */}
      {mounted &&
        createPortal(
          <div id="student-dossier-print-portal" className="student-dossier-print-portal">
            <StudentPrintDossier
              student={student}
              payments={payments}
              attendance={attendance}
              assessments={assessments}
              categoryName={categoryName}
              courseDuration={courseDuration}
              gstRate={gstRate}
              isPortalPrint={true}
              certificateVerificationCode={certificateVerificationCode}
            />
          </div>,
          document.body,
        )}

      {/* ─── ON-SCREEN PDF PREVIEW MODAL ─── */}
      {showPrintPreviewModal && (
        <div
          ref={printPreviewRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="print-preview-modal-title"
          className="print:hidden fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex flex-col items-center justify-start p-4 sm:p-6 overflow-y-auto"
        >
          {/* Top Modal Controls */}
          <div className="w-full max-w-4xl bg-slate-900 text-white rounded-t-2xl px-5 py-3.5 flex items-center justify-between border-b border-slate-800 shadow-lg sticky top-0 z-10">
            <div className="flex items-center gap-2">
              <FileText size={18} className="text-emerald-400" />
              <div>
                <h3 id="print-preview-modal-title" className="text-sm font-bold tracking-tight">
                  Student Record Preview
                </h3>
                <p className="text-[11px] text-slate-400">A4 printout for {student.name}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={handlePrint}
                className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs"
              >
                <Printer size={15} className="mr-1.5" />
                Print / Save PDF
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPrintPreviewModal(false)}
                className="text-slate-400 hover:text-white hover:bg-slate-800"
                aria-label="Close Preview"
              >
                <X size={18} />
              </Button>
            </div>
          </div>

          {/* Dossier Document Paper */}
          <div className="w-full max-w-4xl bg-slate-100 p-4 sm:p-8 rounded-b-2xl shadow-2xl border border-slate-700/50 mb-12">
            <div className="bg-white rounded-xl shadow-md border border-slate-200 overflow-hidden">
              <StudentPrintDossier
                student={student}
                payments={payments}
                attendance={attendance}
                assessments={assessments}
                categoryName={categoryName}
                courseDuration={courseDuration}
                gstRate={gstRate}
                certificateVerificationCode={certificateVerificationCode}
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}
