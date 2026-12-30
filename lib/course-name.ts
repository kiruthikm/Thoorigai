/**
 * Tidies a course name as it is saved: "DIGITAL MARKETING WITH Ai" becomes "Digital Marketing with AI".
 *
 * Short forms keep their usual spelling. A word typed in mixed case ("ThoorigAI") is left as typed, and so is a
 * short word in capitals inside an otherwise normal name, which is taken to be a short form.
 */

const SHORT_FORMS = new Map(
  [
    'AI',
    'API',
    'AWS',
    'BI',
    'CRM',
    'CSS',
    'DevOps',
    'ERP',
    'GCP',
    'HR',
    'HTML',
    'IoT',
    'IT',
    'MEAN',
    'MERN',
    'ML',
    'MS',
    'NLP',
    'PHP',
    'QA',
    'SAP',
    'SEO',
    'SQL',
    'UI',
    'UX',
  ].map((word) => [word.toLowerCase(), word]),
)

/** Written small unless they start the name. */
const SMALL_WORDS = new Set(['and', 'for', 'in', 'of', 'on', 'or', 'the', 'to', 'with'])

export function tidyCourseName(name: string): string {
  const spaced = name.trim().replace(/\s+/g, ' ')
  const hasSmallLetters = /\p{Ll}/u.test(spaced)

  return spaced.replace(/[\p{L}\p{M}\p{N}'’]+/gu, (word: string, offset: number) => {
    const shortForm = SHORT_FORMS.get(word.toLowerCase())
    if (shortForm) return shortForm
    if (/\p{N}/u.test(word)) return word
    const upper = word === word.toUpperCase()
    const lower = word === word.toLowerCase()
    if (upper === lower) return word
    if (offset > 0 && SMALL_WORDS.has(word.toLowerCase())) return word.toLowerCase()
    if (upper && hasSmallLetters && word.length <= 3) return word
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  })
}
