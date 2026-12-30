import { describe, expect, it } from 'vitest'
import {
  certificateStudioFields,
  courseStudioFields,
  durationLabel,
  indefiniteArticle,
  studioForCategory,
} from '@/lib/studios'

describe('studios', () => {
  it('words a course length for the certificate', () => {
    expect(durationLabel('3 Months')).toBe('3-month')
    expect(durationLabel('1.5 Months')).toBe('1.5-month')
    expect(durationLabel('4 weeks')).toBe('4-week')
    expect(durationLabel('')).toBe('')
    expect(durationLabel(undefined)).toBe('')
  })

  it('picks the article by how the number is said', () => {
    expect(indefiniteArticle('4-week')).toBe('a')
    expect(indefiniteArticle('1.5-month')).toBe('a')
    expect(indefiniteArticle('8-week')).toBe('an')
    expect(indefiniteArticle('11-week')).toBe('an')
  })

  it('puts internships in the Product Studio and leaves Marketing courses where they are', () => {
    expect(studioForCategory('Internship - I')).toEqual({ studio: 'product', programType: 'internship' })
    expect(studioForCategory('Elite', 'product')).toEqual({ studio: 'learning', programType: 'course' })
    expect(studioForCategory('Internship - I', 'marketing')).toEqual({ studio: 'marketing', programType: 'internship' })
  })

  it('reads an older certificate as having no studio', () => {
    expect(certificateStudioFields({ studio: null, program_type: null })).toEqual({
      studio: undefined,
      programType: undefined,
      courseTitle: undefined,
      duration: undefined,
    })
    expect(courseStudioFields({})).toMatchObject({ studio: 'learning', programType: 'course' })
  })
})
