import { describe, expect, it } from 'vitest'
import { tidyCourseName } from './course-name'

describe('tidyCourseName', () => {
  it('writes a shouted or lower-case name normally, keeping short forms', () => {
    expect(tidyCourseName('DIGITAL MARKETING')).toBe('Digital Marketing')
    expect(tidyCourseName('DIGITAL MARKETING WITH Ai')).toBe('Digital Marketing with AI')
    expect(tidyCourseName('Data analytics')).toBe('Data Analytics')
    expect(tidyCourseName('ui/ux design')).toBe('UI/UX Design')
    expect(tidyCourseName('  Intern  Gen-ai ')).toBe('Intern Gen-AI')
    expect(tidyCourseName('CORE JAVA')).toBe('Core Java')
  })

  it('leaves mixed case and deliberate short forms alone', () => {
    for (const name of [
      'ThoorigAI Course - Internship',
      'Crash Course (1.5 Months)',
      'Intern Data Analyst (15 Days)',
      'Data Science & AI',
      'UI/UX Design Masterclass',
      'iOS Development',
      "Master's Programme",
      'DSA Basics',
    ]) {
      expect(tidyCourseName(name)).toBe(name)
    }
  })

  it('changes nothing the second time', () => {
    const once = tidyCourseName('PROMPT  ENGINEERING FOR EVERYONE')
    expect(once).toBe('Prompt Engineering for Everyone')
    expect(tidyCourseName(once)).toBe(once)
  })
})
