import { isValidPhone } from '@/lib/validation/user-profile'

export type NameParts = { firstName: string; lastName: string }

/** "Priya" + "Raman" -> "Priya Raman"; either part may be empty. */
export function joinName({ firstName, lastName }: NameParts): string {
  return [firstName.trim(), lastName.trim()].filter(Boolean).join(' ')
}

/**
 * profiles.full_name stays the one name the app uses; this splits it for the two inputs. The last word is the last
 * name unless `storedLastName` (profile metadata) says otherwise. A stored one the full name no longer ends with is
 * ignored: the name was changed elsewhere since.
 */
export function splitName(fullName: string, storedLastName?: unknown): NameParts {
  const full = fullName.trim()
  if (storedLastName === '') return { firstName: full, lastName: '' }
  if (typeof storedLastName === 'string' && full.endsWith(` ${storedLastName}`)) {
    return { firstName: full.slice(0, -storedLastName.length).trim(), lastName: storedLastName }
  }
  const [, firstName, lastName] = /^(.*\S)\s+(\S+)$/.exec(full) ?? [null, full, '']
  return { firstName, lastName }
}

/** The last name to store beside the full name, or undefined when splitting the full name already gives it. */
export function lastNameToStore(name: NameParts): string | undefined {
  const lastName = name.lastName.trim()
  return splitName(joinName(name)).lastName === lastName ? undefined : lastName
}

export const EMERGENCY_KEYS = ['emergencyName', 'emergencyRelation', 'emergencyPhone'] as const
export type EmergencyContact = Record<(typeof EMERGENCY_KEYS)[number], string>

/**
 * The emergency contact as three fields. Older profiles hold one text ("Ravi 98765 43210") under `emergencyContact`:
 * its phone number goes to the phone field and everything else to the name, so nothing typed is lost.
 */
export function emergencyContactFrom(contact: Record<string, unknown>): EmergencyContact {
  const read = (key: string) => (contact[key] === null || contact[key] === undefined ? '' : String(contact[key]))
  const parts = {
    emergencyName: read('emergencyName'),
    emergencyRelation: read('emergencyRelation'),
    emergencyPhone: read('emergencyPhone'),
  }
  const legacy = read('emergencyContact').trim()
  if (!legacy || Object.values(parts).some(Boolean)) return parts

  const phone = /\+?\d[\d\s().-]*\d/.exec(legacy)?.[0] ?? ''
  if (!isValidPhone(phone)) return { ...parts, emergencyName: legacy }
  const name = legacy
    .replace(phone, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;|/–-]+|[\s,:;|/–-]+$/g, '')
  return { ...parts, emergencyName: name, emergencyPhone: phone }
}
