import { describe, expect, it } from 'vitest'
import { contactDetailsSchema, fullNameSchema, isValidPhone, userMetadataSchema } from '@/lib/validation/user-profile'
import { userDetailsForm, userDetailsPayload } from '@/modules/shared/components/user-roles/model'
import { DEFAULT_TIMEZONE, formFromProfile, hasChanges, payloadFromForm, validateForm } from './user-settings-form'

const profile = {
  fullName: 'Asha K',
  contactDetails: { phone: '+91 98765 43210', city: 'Madurai', notes: 'Evenings only', whatsapp: '+91 90000 00000' },
  metadata: { department: 'Training', timezone: 'Asia/Dubai', slack: '@asha', years: 4, skills: ['React', 'SQL'] },
}

describe('user settings form', () => {
  it('round-trips a stored profile without changing it', () => {
    const form = formFromProfile(profile)
    expect(payloadFromForm(form)).toEqual(profile)
    expect(hasChanges(form, formFromProfile(profile))).toBe(false)
  })

  it('keeps contact keys it has no input for', () => {
    const form = formFromProfile(profile)
    expect(payloadFromForm({ ...form, contact: { ...form.contact, city: '' } }).contactDetails).toEqual({
      phone: '+91 98765 43210',
      notes: 'Evenings only',
      whatsapp: '+91 90000 00000',
    })
  })

  it('keeps untouched custom values in their stored type and parses edited JSON', () => {
    const form = formFromProfile(profile)
    const custom = form.custom.map((field) => (field.key === 'skills' ? { ...field, value: '["Go"]' } : field))
    const { metadata } = payloadFromForm({ ...form, custom })
    expect(metadata.years).toBe(4)
    expect(metadata.skills).toEqual(['Go'])
  })

  it('defaults the time zone and trims every field', () => {
    const form = formFromProfile({ fullName: '  Ravi  ' })
    expect(form.details.timezone).toBe(DEFAULT_TIMEZONE)
    expect(payloadFromForm({ ...form, contact: { ...form.contact, city: '  Chennai ' } })).toMatchObject({
      fullName: 'Ravi',
      contactDetails: { city: 'Chennai' },
    })
  })

  it('notices a change, and that reverting it is no change', () => {
    const saved = formFromProfile(profile)
    const edited = { ...saved, lastName: 'Kumar' }
    expect(hasChanges(edited, saved)).toBe(true)
    expect(hasChanges({ ...edited, lastName: 'K ' }, saved)).toBe(false)
  })

  it('reports invalid name, phone and email', () => {
    const form = formFromProfile(profile)
    const errors = validateForm({
      ...form,
      firstName: '   ',
      contact: { ...form.contact, phone: '12', altPhone: 'call me', email: 'asha@', emergencyPhone: '9' },
    })
    expect(Object.keys(errors).sort()).toEqual(['altPhone', 'email', 'emergencyPhone', 'firstName', 'phone'])
    expect(validateForm(form)).toEqual({})
  })

  it('rejects custom field names that clash, repeat or are malformed', () => {
    const form = formFromProfile({ fullName: 'Asha' })
    const errors = validateForm({
      ...form,
      custom: [
        { id: 'a', key: 'department', value: 'x' },
        { id: 'b', key: 'blood_group', value: 'O+' },
        { id: 'c', key: 'Blood_Group', value: 'O+' },
        { id: 'd', key: '9lives', value: 'x' },
        { id: 'e', key: '', value: 'orphan value' },
        { id: 'f', key: '', value: '' },
      ],
    })
    expect(Object.keys(errors).sort()).toEqual(['custom:a', 'custom:c', 'custom:d', 'custom:e'])
  })
})

describe('first and last name', () => {
  it('takes the last word as the last name, and allows a single name', () => {
    expect(formFromProfile({ fullName: 'Kiran Kumar M' })).toMatchObject({ firstName: 'Kiran Kumar', lastName: 'M' })
    expect(formFromProfile({ fullName: 'Ravi' })).toMatchObject({ firstName: 'Ravi', lastName: '' })
    expect(validateForm(formFromProfile({ fullName: 'Ravi' }))).toEqual({})
  })

  it.each([
    ['Kiran', 'Kumar M'],
    ['Mary Ann', ''],
    ['Priya', 'Raman'],
  ])('reads back "%s" + "%s" as typed', (firstName, lastName) => {
    const payload = payloadFromForm({ ...formFromProfile({ fullName: 'X' }), firstName, lastName })
    expect(payload.fullName).toBe(`${firstName} ${lastName}`.trim())
    const reread = formFromProfile(payload)
    expect(reread).toMatchObject({ firstName, lastName, custom: [] })
  })

  it('ignores a stored last name after the full name was changed elsewhere', () => {
    expect(formFromProfile({ fullName: 'Kiran Raj', metadata: { lastName: 'Kumar M' } })).toMatchObject({
      firstName: 'Kiran',
      lastName: 'Raj',
    })
  })
})

describe('emergency contact', () => {
  it.each([
    ['Ravi 98765 43210', 'Ravi', '98765 43210'],
    ['Ravi (father) - +91 98765 43210', 'Ravi (father)', '+91 98765 43210'],
    ['98765-43210, Meena', 'Meena', '98765-43210'],
    ['Meena, flat 12', 'Meena, flat 12', ''],
  ])('splits the older text "%s"', (emergencyContact, name, phone) => {
    const form = formFromProfile({ fullName: 'Asha', contactDetails: { emergencyContact } })
    expect(form.contact).toMatchObject({ emergencyName: name, emergencyRelation: '', emergencyPhone: phone })
    expect(payloadFromForm(form).contactDetails).not.toHaveProperty('emergencyContact')
  })
})

describe('profile validation schemas', () => {
  it('rejects a name of only spaces and trims a real one', () => {
    expect(fullNameSchema.safeParse('   ').success).toBe(false)
    expect(fullNameSchema.parse('  Asha ')).toBe('Asha')
  })

  it('checks phone numbers by their digit count', () => {
    expect(isValidPhone('+91 98765 43210')).toBe(true)
    expect(isValidPhone('(0452) 234-5678')).toBe(true)
    expect(isValidPhone('0000000000')).toBe(false)
    expect(isValidPhone('12345')).toBe(false)
    expect(isValidPhone('98765abc43')).toBe(false)
  })

  it('validates known contact fields and keeps unknown ones', () => {
    expect(contactDetailsSchema.safeParse({ email: 'not-an-email' }).success).toBe(false)
    expect(contactDetailsSchema.parse({ email: '', whatsapp: 'x' })).toEqual({ email: '', whatsapp: 'x' })
  })

  it('caps metadata size and key names', () => {
    expect(userMetadataSchema.safeParse({ department: 'Training', skills: ['React'] }).success).toBe(true)
    expect(userMetadataSchema.safeParse({ 'bad key': 'x' }).success).toBe(false)
    expect(userMetadataSchema.safeParse({ blob: 'x'.repeat(9000) }).success).toBe(false)
    const tooMany = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`k${i}`, i]))
    expect(userMetadataSchema.safeParse(tooMany).success).toBe(false)
  })
})

describe('admin edit-user form', () => {
  it('keeps the time zone and notes it has no input for', () => {
    const form = userDetailsForm({
      id: 'u1',
      full_name: 'Asha',
      role: 'staff',
      created_at: null,
      contact_details: { phone: '+91 98765 43210', notes: 'Evenings only' },
      metadata: { department: 'Training', timezone: 'Asia/Dubai' },
    })
    const payload = userDetailsPayload({ ...form, department: 'Accounts' })
    expect(payload.metadata).toEqual({ department: 'Accounts', timezone: 'Asia/Dubai' })
    expect(payload.contactDetails).toEqual({ phone: '+91 98765 43210', notes: 'Evenings only' })
  })

  it('edits the same emergency contact fields and keeps the stored last name', () => {
    const form = userDetailsForm({
      id: 'u1',
      full_name: 'Kiran Kumar M',
      role: 'staff',
      created_at: null,
      contact_details: { emergencyContact: 'Ravi 98765 43210' },
      metadata: { lastName: 'Kumar M' },
    })
    expect(form.customMeta).toEqual([])
    const payload = userDetailsPayload({ ...form, emergencyRelation: 'Father' })
    expect(payload.metadata).toEqual({ lastName: 'Kumar M' })
    expect(payload.contactDetails).toEqual({
      emergencyName: 'Ravi',
      emergencyRelation: 'Father',
      emergencyPhone: '98765 43210',
    })
  })
})
