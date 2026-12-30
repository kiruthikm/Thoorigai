/**
 * Tidies a person's name as it is typed on registration or edit.
 *
 * 1. Dots used where a space belongs: "JOHN SAMUEL.J" and "JAISHNAVI P.M" become "JOHN SAMUEL J" and
 *    "JAISHNAVI P M". A dot is replaced by a space only when it joins a word to a single-letter initial (or one
 *    initial to the next, with no dot after the last one). "A.K. KUMAR", "S. SIVA" and "S.SIVA" keep their dots.
 * 2. Capitals: a word typed all in capitals or all in small letters is written "Like This". A word typed in mixed
 *    case ("McDonald", "DeSouza") is left as typed. Initials stay in capitals: a single letter, two capitals
 *    ("PM"), or up to three letters with no vowel ("NPG").
 * 3. Extra spaces are removed.
 */

const LETTER = String.raw`\p{L}`
/** A word of two or more letters ("SAMUEL"); hyphens and apostrophes stay inside it ("ANNA-MARIE", "O'NEIL"). */
const WORD = `${LETTER}[${LETTER}'’-]+`

/** A word glued to initials by dots: "SAMUEL.J", "SAMUEL.J.K", "SAMUEL.J." (a trailing dot is kept). */
const WORD_THEN_INITIALS = new RegExp(`^${WORD}(?:\\.${LETTER})+\\.?$`, 'u')
/** Initials with a dot between them but none after the last: "P.M". ("A.K." is the usual way, and is not touched.) */
const BARE_INITIALS = new RegExp(`^${LETTER}(?:\\.${LETTER})+$`, 'u')
/** A dot straight before a single letter that ends the token or is itself followed by a dot. */
const DOT_BEFORE_INITIAL = new RegExp(`(.)\\.(?=${LETTER}(?:\\.|$))`, 'gu')

function splitInitials(token: string): string {
  if (!token.includes('.')) return token
  if (!WORD_THEN_INITIALS.test(token) && !BARE_INITIALS.test(token)) return token
  return token.replace(DOT_BEFORE_INITIAL, '$1 ')
}

const titleCase = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()

/** One run of letters, such as the "NEIL" of "O'NEIL". */
function caseNamePart(part: string): string {
  // A run with digits in it is a reference, not a name.
  if (/\p{N}/u.test(part)) return part
  const upper = part === part.toUpperCase()
  const lower = part === part.toLowerCase()
  // Mixed case is deliberate; a script without capitals is both.
  if (upper === lower) return part
  if (part.length <= 3 && !/[aeiouy]/i.test(part)) return part.toUpperCase()
  if (upper && part.length === 2) return part
  return titleCase(part)
}

export function tidyPersonName(name: string): string {
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\S+/g, splitInitials)
    .replace(/[\p{L}\p{M}\p{N}]+/gu, caseNamePart)
}
