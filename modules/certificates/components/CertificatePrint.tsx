'use client'

import { ArrowLeft, CheckCircle2, Printer, RefreshCw, Save as SaveIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { CertificateRecord, Student } from '@/lib/types'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { brand } from '@/lib/brand'
import { apiErrorMessage } from '@/lib/api/error-message'
import { EARLIEST_CERTIFICATE_DATE } from '@/lib/validation'
import { signatureFor } from '@/lib/signatories'
import { certificateLength, lengthFitsDates, lengthInWords, lengthOfDates } from '@/lib/certificate-length'
import { STUDIOS, type CertificateCourse, type Studio } from '@/lib/studios'
import { useSignatories } from '@/lib/hooks/useSignatories'
import { CertificateArtwork, DEFAULT_CERTIFICATE_SKILLS } from './CertificateArtwork'
import { CERTIFICATE_QR_OPTIONS } from '../qr'

const CERT_W = 620
const CERT_H = 877

const DEFAULT_SKILLS = DEFAULT_CERTIFICATE_SKILLS

function todayISO() {
  const today = new Date()
  return (
    today.getFullYear() +
    '-' +
    String(today.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(today.getDate()).padStart(2, '0')
  )
}

/** Placeholder shown until the certificate is issued; the database assigns the real number. */
function genCertId(studio: Studio | null) {
  const code = studio ? `${STUDIOS[studio].code}-` : ''
  return `TAI-${code}${new Date().getFullYear()}-XXXX`
}

function parseBatchToISO(batch: string) {
  if (!batch) return ''
  const d = new Date(batch)
  if (!isNaN(d.getTime())) {
    return (
      d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
    )
  }
  return ''
}

type CertFormState = {
  studentName: string
  courseName: string
  duration: string
  startDate: string
  endDate: string
  issueDate: string
  certId: string
  skills: string
  director: string
  trainer: string
}

/** What an issued certificate prints, exactly as it is on record (and as its public page shows it). */
function formFromRecord(record: CertificateRecord): CertFormState {
  return {
    studentName: record.studentName,
    courseName: record.courseTitle ?? record.courseName,
    duration: record.duration ?? '',
    startDate: record.startDate ?? '',
    endDate: record.endDate ?? '',
    issueDate: record.issueDate,
    certId: record.certificateId,
    skills: (record.skills ?? []).join('\n'),
    director: record.directorName ?? '',
    trainer: record.trainerName ?? '',
  }
}

/** A certificate not issued yet: the student's details and what their course puts on a certificate. */
function draftForm(student: Student, course: CertificateCourse | undefined): CertFormState {
  const startDate = student.batchStartDate ?? parseBatchToISO(student.batch)
  const endDate = student.batchEndDate ?? todayISO()
  return {
    studentName: student.name,
    courseName: course?.title ?? student.course,
    duration: certificateLength({
      courseLength: course?.duration ?? '',
      startDate,
      endDate,
      endSetByHand: Boolean(student.batchEndManual),
    }),
    startDate,
    endDate,
    issueDate: todayISO(),
    certId: genCertId(course?.studio ?? 'learning'),
    skills: DEFAULT_SKILLS.join('\n'),
    director: '',
    trainer: '',
  }
}

const skillLines = (skills: string) =>
  skills
    .split('\n')
    .map((skill) => skill.trim())
    .filter(Boolean)

const sameDetails = (a: CertFormState, b: CertFormState) =>
  (Object.keys(a) as Array<keyof CertFormState>).every((key) =>
    key === 'skills' ? skillLines(a.skills).join('\n') === skillLines(b.skills).join('\n') : a[key] === b[key],
  )

/** What to tell someone when a save is refused: the first field that is wrong, or the reason given. */
function saveErrorMessage(body: unknown, status: number): string {
  const details = (body as { error?: { details?: Array<{ message?: string }> } } | null)?.error?.details
  const field = Array.isArray(details) ? details.find((issue) => issue?.message)?.message : undefined
  return field ?? apiErrorMessage(body, `Request failed (${status})`)
}

/** Director or Trainer: picked from the signatories, or typed while there are none to pick from. */
function SignatoryField({
  label,
  value,
  names,
  onChange,
}: {
  label: string
  value: string
  names: string[]
  onChange: (value: string) => void
}) {
  // A certificate issued under another name keeps it.
  const options = value && !names.includes(value) ? [...names, value] : names
  return (
    <label className="edit-label">
      {label}
      {names.length > 0 ? (
        <select value={value} onChange={(e) => onChange(e.target.value)} className="edit-input edit-input-light">
          <option value="">Not chosen</option>
          {options.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      ) : (
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={`${label} name`}
          className="edit-input edit-input-light"
        />
      )}
    </label>
  )
}

export function CertificatePrint({
  student,
  onBack,
  className,
  certificateRecord,
  course,
  canEditIssued = false,
}: {
  student: Student
  onBack: () => void
  className?: string
  certificateRecord?: CertificateRecord
  /** The student's course, for a certificate not issued yet. */
  course?: CertificateCourse
  /** Admins may correct a certificate after it is issued; everyone else can only look at it and print it. */
  canEditIssued?: boolean
}) {
  const router = useRouter()
  // The certificate on record: passed in, or returned when this page issues it.
  const [issued, setIssued] = useState<CertificateRecord | null>(certificateRecord ?? null)
  const revoked = Boolean(issued?.revokedAt)
  const editable = !issued || (canEditIssued && !revoked)
  // An issued certificate keeps its studio and type; one issued before studios has none.
  const studio = issued ? (issued.studio ?? null) : (course?.studio ?? 'learning')
  const programType = issued ? (issued.programType ?? null) : (course?.programType ?? 'course')
  const signatoryRole = studio && programType === 'internship' ? 'Mentor' : 'Trainer'

  // What the form goes back to on reset; for an issued certificate, what is on record.
  const [baseline, setBaseline] = useState<CertFormState>(() =>
    certificateRecord ? formFromRecord(certificateRecord) : draftForm(student, course),
  )
  const [form, setForm] = useState<CertFormState>(baseline)

  // Until someone types a length, a new certificate's follows its dates. An issued one only changes by hand.
  const [lengthTyped, setLengthTyped] = useState(false)
  const courseLength = course?.duration ?? ''

  const signatories = useSignatories('certificate')
  const signatoryNames = signatories.map((s) => s.name)

  const containerRef = useRef<HTMLElement>(null)
  const [scale, setScale] = useState(1)
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [savedMessage, setSavedMessage] = useState('')
  const [qrCode, setQrCode] = useState<string | null>(null)
  // Only issued certificates get a QR.
  const verificationCode = issued?.verificationCode ?? null
  const [printAfterSave, setPrintAfterSave] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        const scaleX = width / CERT_W
        const scaleY = height / CERT_H
        setScale(Math.min(scaleX, scaleY, 1))
      }
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  // Generate QR code when verification code changes
  useEffect(() => {
    const generateQRCode = async () => {
      try {
        if (verificationCode) {
          const verificationUrl = `${brand.verifyBaseUrl}/verify/${verificationCode}`
          const QRCode = (await import('qrcode')).default
          const qrCodeDataUrl = await QRCode.toDataURL(verificationUrl, CERTIFICATE_QR_OPTIONS)
          setQrCode(qrCodeDataUrl)
        } else {
          setQrCode(null)
        }
      } catch (err) {
        console.error('Certificate QR generation failed.')
        setQrCode(null)
      }
    }

    generateQRCode()
  }, [verificationCode])

  // Print once what was just saved is on the page, with the QR of a certificate that was just issued.
  useEffect(() => {
    if (!printAfterSave || (verificationCode && !qrCode)) return
    setPrintAfterSave(false)
    window.print()
  }, [printAfterSave, verificationCode, qrCode])

  // Typed changes to an issued certificate are not on record until they are saved.
  const unsaved = Boolean(issued) && editable && !sameDetails(form, baseline)
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])
  const leave = () => {
    if (!unsaved || window.confirm('Leave without saving your changes?')) onBack()
  }

  const set = <K extends keyof CertFormState>(key: K, value: CertFormState[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }))

  const setLength = (duration: string) => {
    setLengthTyped(true)
    set('duration', duration)
  }

  const setDate = (key: 'startDate' | 'endDate', value: string) =>
    setForm((prev) => {
      const next = { ...prev, [key]: value }
      if (issued || lengthTyped) return next
      const moved = next.startDate !== baseline.startDate || next.endDate !== baseline.endDate
      const endSetByHand = moved || Boolean(student.batchEndManual)
      return { ...next, duration: certificateLength({ courseLength, ...next, endSetByHand }) }
    })

  const lengthWrong = Boolean(studio) && editable && !lengthFitsDates(form.duration, form.startDate, form.endDate)
  const datesLength = lengthWrong ? lengthOfDates(form.startDate, form.endDate, form.duration) : ''
  // Why a new certificate does not start with the length of its course.
  const lengthNote =
    issued || lengthTyped || form.duration === courseLength
      ? ''
      : form.duration
        ? `From the dates. The course is ${lengthInWords(courseLength)}.`
        : `Left out: the dates run longer than the ${courseLength} course.`

  const resetForm = () => {
    setForm(baseline)
    setLengthTyped(false)
    setSaveStatus('idle')
    setSaveError(null)
  }

  /** Issues the certificate, or saves the changes to one already issued. */
  const saveCertificate = async (): Promise<boolean> => {
    if (issued && !unsaved) return true
    try {
      setSaveStatus('saving')
      setSaveError(null)
      const details = {
        studentName: form.studentName,
        courseName: form.courseName,
        duration: form.duration,
        startDate: form.startDate || null,
        endDate: form.endDate || null,
        issueDate: form.issueDate,
        skills: skillLines(form.skills),
        directorName: form.director || null,
        trainerName: form.trainer || null,
      }
      const res = await fetch('/api/certificates', {
        method: issued ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          issued
            ? { id: issued.id, ...details }
            : { studentRowId: student.id ?? null, studentRegisterId: student.registerId, ...details },
        ),
      })
      const body = (await res.json().catch(() => null)) as { data?: CertificateRecord } | null
      if (!res.ok) throw new Error(saveErrorMessage(body, res.status))
      if (!body?.data) throw new Error('The server did not confirm the save. Reload the page to check it.')
      // Show what is on record: the number and the tidied name come from the database, and an edit keeps its QR code.
      const saved = { ...body.data, verificationCode: body.data.verificationCode ?? issued?.verificationCode }
      const savedForm = formFromRecord(saved)
      setIssued(saved)
      setBaseline(savedForm)
      setForm(savedForm)
      setSavedMessage(issued ? 'Changes saved.' : 'Certificate saved to records.')
      setSaveStatus('saved')
      setTimeout(() => setSaveStatus((status) => (status === 'saved' ? 'idle' : status)), 4000)
      // Pages already visited would show the old details on the way back. The issue page is left alone: reloading it
      // now would leave it for the certificate's own page, in the middle of printing.
      if (certificateRecord) router.refresh()
      return true
    } catch (err) {
      setSaveStatus('error')
      setSaveError(err instanceof Error ? err.message : 'Unknown error')
      return false
    }
  }

  // A printed certificate must match the record and be verifiable, so printing saves first.
  const printCertificate = async () => {
    if (issued && !unsaved) {
      window.print()
      return
    }
    if (await saveCertificate()) setPrintAfterSave(true)
  }

  const artwork = (details: CertFormState) => (
    <CertificateArtwork
      studentName={details.studentName}
      courseName={details.courseName}
      startDate={details.startDate}
      endDate={details.endDate}
      issueDate={details.issueDate}
      certificateId={details.certId}
      studio={studio}
      programType={programType}
      duration={details.duration}
      skills={skillLines(details.skills)}
      directorName={details.director}
      trainerName={details.trainer}
      directorSignature={signatureFor(signatories, details.director)}
      trainerSignature={signatureFor(signatories, details.trainer)}
      qrCode={verificationCode ? qrCode : undefined}
    />
  )

  const saving = saveStatus === 'saving'
  const note = !issued
    ? 'Fill in the fields below. The certificate updates as you type.'
    : revoked
      ? 'This certificate was revoked and can no longer be changed.'
      : editable
        ? 'Saved changes also show on the public page. The number and QR code stay the same.'
        : 'This certificate is issued. Only an admin can change it.'

  return (
    <>
      <div className={className ? `preview-page ${className}` : 'preview-page'}>
        <div className="back-row">
          <Button variant="secondary" onClick={leave}>
            <ArrowLeft size={16} className="mr-2" />
            Back
          </Button>
        </div>
        <div className="preview-layout">
          <aside className="edit-sidebar edit-sidebar-light">
            <div className="edit-sidebar-header edit-sidebar-header-light">
              <h1 className="edit-form-heading">Certificate Details</h1>
              <p className="edit-form-sub">{note}</p>
            </div>

            <fieldset className="edit-sidebar-body edit-fieldset" disabled={!editable || saving}>
              <div className="edit-section">
                <div className="edit-section-title">Recipient</div>
                <label className="edit-label">
                  Student Name
                  <span className="edit-req">*</span>
                  <input
                    type="text"
                    placeholder="e.g., Priya Ramesh"
                    value={form.studentName}
                    onChange={(e) => set('studentName', e.target.value)}
                    // A new certificate takes the name on the student record.
                    readOnly={!issued}
                    className="edit-input edit-input-light"
                  />
                </label>
                {!issued && <p className="edit-form-sub mt-1">From the student record.</p>}
              </div>

              <div className="edit-section">
                <div className="edit-section-title">Course</div>
                <label className="edit-label">
                  {studio ? 'Name on certificate' : 'Course Name'}
                  <span className="edit-req">*</span>
                  <input
                    type="text"
                    placeholder="e.g., Digital Marketing"
                    value={form.courseName}
                    onChange={(e) => set('courseName', e.target.value)}
                    className="edit-input edit-input-light"
                  />
                </label>
                {studio && (
                  <>
                    <label className="edit-label">
                      Duration
                      <input
                        type="text"
                        maxLength={30}
                        placeholder="e.g., 3-month"
                        value={form.duration}
                        onChange={(e) => setLength(e.target.value)}
                        aria-describedby="certificate-length-note"
                        className="edit-input edit-input-light"
                      />
                    </label>
                    <div id="certificate-length-note" className="edit-length-note" aria-live="polite">
                      {lengthWrong ? (
                        <span className="edit-length-wrong">
                          The dates cover about {lengthInWords(datesLength)}, but this says {form.duration.trim()}.
                        </span>
                      ) : (
                        lengthNote
                      )}
                    </div>
                    {lengthWrong && (
                      <div className="edit-length-fixes">
                        <button type="button" onClick={() => setLength(datesLength)}>
                          Use {datesLength}
                        </button>
                        <button type="button" onClick={() => setLength('')}>
                          Leave it out
                        </button>
                      </div>
                    )}
                  </>
                )}
                <div className="edit-row2">
                  <label className="edit-label">
                    Start Date
                    <input
                      type="date"
                      value={form.startDate}
                      onChange={(e) => setDate('startDate', e.target.value)}
                      className="edit-input edit-input-light"
                    />
                  </label>
                  <label className="edit-label">
                    End Date
                    <span className="edit-req">*</span>
                    <input
                      type="date"
                      value={form.endDate}
                      onChange={(e) => setDate('endDate', e.target.value)}
                      className="edit-input edit-input-light"
                    />
                  </label>
                </div>
              </div>

              <div className="edit-section">
                <div className="edit-section-title">Issuance</div>
                <label className="edit-label">
                  Certificate Issued Date
                  <input
                    type="date"
                    value={form.issueDate}
                    min={EARLIEST_CERTIFICATE_DATE}
                    onChange={(e) => set('issueDate', e.target.value)}
                    className="edit-input edit-input-light"
                  />
                </label>
                <label className="edit-label">
                  Certificate ID
                  <input type="text" value={form.certId} readOnly className="edit-input edit-input-light" />
                </label>
                {!issued && <p className="edit-form-sub mt-1">Numbered when you save.</p>}
              </div>

              <div className="edit-section">
                <div className="edit-section-title">Skills Highlighted</div>
                <label className="edit-label">
                  One per line
                  <textarea
                    rows={4}
                    value={form.skills}
                    onChange={(e) => set('skills', e.target.value)}
                    className="edit-input edit-input-light"
                    placeholder="Project Development&#10;Data Analysis&#10;Team Collaboration&#10;Problem Solving"
                  />
                </label>
              </div>

              <div className="edit-section">
                <div className="edit-section-title">Signatories</div>
                <div className="edit-row2">
                  <SignatoryField
                    label="Director"
                    value={form.director}
                    names={signatoryNames}
                    onChange={(name) => set('director', name)}
                  />
                  <SignatoryField
                    label={signatoryRole}
                    value={form.trainer}
                    names={signatoryNames}
                    onChange={(name) => set('trainer', name)}
                  />
                </div>
              </div>
            </fieldset>

            <div className="edit-sidebar-actions">
              {saveStatus === 'saved' && (
                <div className="edit-status edit-status-success" aria-live="polite">
                  <CheckCircle2 size={14} className="mr-2" /> {savedMessage}
                </div>
              )}
              {saveStatus === 'error' && saveError && (
                <div className="edit-status edit-status-error" role="alert">
                  Save failed: {saveError}
                </div>
              )}
              <div className="edit-actions-row">
                {editable && (
                  <Button
                    variant="default"
                    className="edit-btn edit-btn-cert-primary"
                    onClick={() => void saveCertificate()}
                    disabled={saving || (Boolean(issued) && !unsaved)}
                  >
                    <SaveIcon size={16} className="mr-2" />
                    {saving ? 'Saving…' : issued ? 'Save changes' : 'Save Certificate'}
                  </Button>
                )}
                <Button
                  variant="default"
                  className="edit-btn"
                  onClick={() => void printCertificate()}
                  disabled={saving}
                  style={editable ? undefined : { gridColumn: '1 / -1' }}
                  title={issued ? undefined : 'Saves the certificate first, so the print carries its verification QR'}
                >
                  <Printer size={16} className="mr-2" /> {issued && !unsaved ? 'Print' : 'Save & Print'}
                </Button>
                {editable && (
                  <Button
                    variant="ghost"
                    className="edit-btn edit-btn-cert-reset"
                    onClick={resetForm}
                    disabled={saving || (Boolean(issued) && !unsaved)}
                  >
                    <RefreshCw size={16} className="mr-2" /> {issued ? 'Undo changes' : 'Reset Form'}
                  </Button>
                )}
              </div>
            </div>
          </aside>

          <main
            className="preview-document-container"
            ref={containerRef}
            style={{ '--scale': scale } as React.CSSProperties}
          >
            <div className="preview-scaler-wrapper ttk-cert-scale">
              <div className="preview-scaler-content ttk-cert-scale">{artwork(form)}</div>
            </div>
          </main>
        </div>
      </div>
      {typeof document !== 'undefined' &&
        // The paper copy of an issued certificate is always what is on record, even with unsaved changes on screen.
        createPortal(<div className="cert-print-root">{artwork(issued ? baseline : form)}</div>, document.body)}
    </>
  )
}
