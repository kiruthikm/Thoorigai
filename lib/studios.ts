import { parseCourseDuration } from '@/lib/batch-schedule'

/** The studios a course belongs to, as certificates name them. The code goes into the certificate number. */
export const STUDIOS = {
  learning: { name: 'Learning Studio', code: 'LS' },
  product: { name: 'Product Studio', code: 'PS' },
  marketing: { name: 'Marketing Studio', code: 'MS' },
} as const

export type Studio = keyof typeof STUDIOS

export const STUDIO_KEYS = ['learning', 'product', 'marketing'] as const satisfies readonly Studio[]

/** What a course is, which decides the certificate's wording. */
export const PROGRAM_TYPES = ['course', 'internship'] as const

export type ProgramType = (typeof PROGRAM_TYPES)[number]

export const isStudio = (value: unknown): value is Studio => STUDIO_KEYS.includes(value as Studio)

export const isProgramType = (value: unknown): value is ProgramType => PROGRAM_TYPES.includes(value as ProgramType)

/**
 * The studio and type a course in this category starts with: internships are the Product Studio, the rest the
 * Learning Studio. A course already in the Marketing Studio stays there.
 */
export function studioForCategory(categoryName: string | null | undefined, current?: Studio) {
  const internship = /intern/i.test(categoryName ?? '')
  return {
    studio: current === 'marketing' ? current : internship ? ('product' as const) : ('learning' as const),
    programType: internship ? ('internship' as const) : ('course' as const),
  }
}

/** What a course contributes to a certificate about to be issued. */
export type CertificateCourse = {
  studio: Studio
  programType: ProgramType
  /** The name to print: the course's certificate name, or the course name. */
  title: string
  /** "3-month"; empty when the course length cannot be read. */
  duration: string
}

/** The studio columns of a course row, as the app names them. */
export function courseStudioFields(row: { studio?: unknown; program_type?: unknown; certificate_name?: unknown }) {
  return {
    studio: isStudio(row.studio) ? row.studio : ('learning' as const),
    programType: isProgramType(row.program_type) ? row.program_type : ('course' as const),
    certificateName: row.certificate_name ? String(row.certificate_name) : undefined,
  }
}

/** The studio columns of a certificate row; all empty on a certificate issued before studios. */
export function certificateStudioFields(row: {
  studio?: unknown
  program_type?: unknown
  course_title?: unknown
  duration_label?: unknown
}) {
  return {
    studio: isStudio(row.studio) ? row.studio : undefined,
    programType: isProgramType(row.program_type) ? row.program_type : undefined,
    courseTitle: row.course_title ? String(row.course_title) : undefined,
    duration: row.duration_label ? String(row.duration_label) : undefined,
  }
}

/** "3 Months" becomes "3-month", as a certificate words it; empty when the length cannot be read. */
export function durationLabel(courseDuration: string | null | undefined): string {
  const parsed = parseCourseDuration(courseDuration)
  return parsed ? `${parsed.amount}-${parsed.unit === 'months' ? 'month' : 'week'}` : ''
}

/** "a 4-week", "an 8-week": numbers that are said with a leading vowel take "an". */
export function indefiniteArticle(label: string): 'a' | 'an' {
  return /^(8|11|18|[aeiou])/i.test(label) ? 'an' : 'a'
}
