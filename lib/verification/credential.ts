import { brand } from '@/lib/brand'
import { isProgramType, isStudio, type ProgramType, type Studio } from '@/lib/studios'

/** One public verification answer, as the credential page and its share image use it. */
export type Credential =
  | {
      status: 'valid'
      kind: 'certificate' | 'invoice' | 'refund'
      code: string
      holderName: string
      courseName: string | null
      /** ISO date (yyyy-mm-dd). */
      issueDate: string
      credentialId: string | null
      /** The invoice's number, or the refund receipt's. */
      invoiceNumber: string | null
      startDate: string | null
      endDate: string | null
      skills: string[]
      amountPaise: number | null
      issuerName: string
      /** Signatories printed on a certificate; null when not recorded or for invoices. */
      directorName: string | null
      trainerName: string | null
      /** Null for invoices, and for certificates issued before studios. */
      studio: Studio | null
      programType: ProgramType | null
      duration: string | null
    }
  | { status: 'invalid' }
  | { status: 'unavailable' }

type Row = {
  status?: string | null
  document_type?: string | null
  student_name?: string | null
  course_name?: string | null
  issue_date?: string | null
  invoice_number?: string | null
  credential_id?: string | null
  start_date?: string | null
  end_date?: string | null
  skills?: string[] | null
  amount_paise?: number | string | null
  issuer_name?: string | null
  director_name?: string | null
  trainer_name?: string | null
  studio?: string | null
  program_type?: string | null
  duration_label?: string | null
}

const isoDate = (value: string | null | undefined) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null

/** Turns a `public_verify_document` row into a Credential. Rows from the older function (fewer columns) work too. */
export function credentialFromRow(code: string, row: Row | null | undefined): Credential {
  if (!row || row.status !== 'Valid') return { status: 'invalid' }
  const issueDate = isoDate(row.issue_date)
  const kind = (['certificate', 'invoice', 'refund'] as const).find((known) => known === row.document_type)
  if (!issueDate || !kind) return { status: 'invalid' }
  const amount = row.amount_paise === null || row.amount_paise === undefined ? null : Number(row.amount_paise)

  return {
    status: 'valid',
    kind,
    code,
    holderName: row.student_name?.trim() || 'Name not recorded',
    courseName: row.course_name?.trim() || null,
    issueDate,
    credentialId: row.credential_id?.trim() || (kind === 'certificate' ? null : row.invoice_number?.trim() || null),
    invoiceNumber: row.invoice_number?.trim() || null,
    startDate: isoDate(row.start_date),
    endDate: isoDate(row.end_date),
    skills: Array.isArray(row.skills) ? row.skills.filter((skill) => typeof skill === 'string' && skill.trim()) : [],
    amountPaise: amount !== null && Number.isFinite(amount) ? amount : null,
    issuerName: row.issuer_name?.trim() || brand.displayName,
    directorName: kind === 'certificate' ? row.director_name?.trim() || null : null,
    trainerName: kind === 'certificate' ? row.trainer_name?.trim() || null : null,
    studio: kind === 'certificate' && isStudio(row.studio) ? row.studio : null,
    programType: kind === 'certificate' && isProgramType(row.program_type) ? row.program_type : null,
    duration: kind === 'certificate' ? row.duration_label?.trim() || null : null,
  }
}

/** The page's own address, as people share it. */
export function credentialUrl(code: string): string {
  return `${brand.verifyBaseUrl}/verify/${encodeURIComponent(code)}`
}

/** "30 Nov 2026". Dates are calendar dates, so format them in UTC to avoid a timezone shift. */
export function formatCredentialDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

export function formatRupees(paise: number): string {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(paise / 100)
}

/** LinkedIn "Add licence or certification" link, prefilled. */
export function linkedInAddToProfileUrl(credential: Extract<Credential, { status: 'valid' }>): string {
  const [year, month] = credential.issueDate.split('-')
  const params = new URLSearchParams({
    startTask: 'CERTIFICATION_NAME',
    name:
      credential.programType === 'internship' && credential.courseName
        ? `${credential.courseName} Internship`
        : (credential.courseName ?? 'Certificate'),
    organizationName: credential.issuerName,
    issueYear: year ?? '',
    issueMonth: String(Number(month ?? '1')),
    certUrl: credentialUrl(credential.code),
  })
  if (credential.credentialId) params.set('certId', credential.credentialId)
  return `https://www.linkedin.com/profile/add?${params.toString()}`
}

export function linkedInShareUrl(code: string): string {
  return `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(credentialUrl(code))}`
}
