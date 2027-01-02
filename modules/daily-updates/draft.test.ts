import { describe, expect, it } from 'vitest'
import { activityDraft, activityLines, asPoints, nextBullet, parseActivity, trimBullets } from './draft'

describe('parseActivity', () => {
  it('reads the counts from the database', () => {
    expect(
      parseActivity({
        attendanceMarks: 24,
        attendanceStudents: 12,
        attendanceCourses: ['Python', 'Java'],
        scoresEntered: 3,
      }),
    ).toMatchObject({
      attendanceMarks: 24,
      attendanceStudents: 12,
      attendanceCourses: ['Python', 'Java'],
      scoresEntered: 3,
    })
  })

  it('treats missing, negative or malformed values as nothing', () => {
    expect(parseActivity(null)).toMatchObject({ attendanceMarks: 0, attendanceCourses: [] })
    expect(parseActivity([])).toMatchObject({ studentsAdded: 0 })
    expect(
      parseActivity({ studentsAdded: -2, paymentsRecorded: 'x', attendanceCourses: ['', 4, 'Python'] }),
    ).toMatchObject({ studentsAdded: 0, paymentsRecorded: 0, attendanceCourses: ['Python'] })
  })
})

describe('activityLines', () => {
  it('says what was done in plain words, attendance first', () => {
    expect(
      activityLines(
        parseActivity({
          attendanceMarks: 30,
          attendanceStudents: 24,
          attendanceCourses: ['Python', 'Full Stack'],
          studentsAdded: 1,
          studentsUpdated: 2,
          paymentsRecorded: 3,
          assessmentsCreated: 1,
          scoresEntered: 18,
          materialsAdded: 2,
          certificatesIssued: 1,
        }),
      ),
    ).toEqual([
      'Marked attendance for 24 students (Python, Full Stack)',
      'Added 1 new student',
      'Updated 2 student records',
      'Recorded 3 payments',
      'Created 1 assessment',
      'Entered 18 scores',
      'Uploaded 2 course materials',
      'Issued 1 certificate',
    ])
  })

  it('copes with attendance marks that name no student or course', () => {
    expect(activityLines(parseActivity({ attendanceMarks: 2 }))).toEqual(['Marked attendance for students'])
  })

  it('has nothing to say about a quiet day', () => {
    expect(activityLines(parseActivity({}))).toEqual([])
  })
})

describe('activityDraft', () => {
  it('turns the lines into bullets', () => {
    expect(activityDraft(parseActivity({ studentsAdded: 2, paymentsRecorded: 1 }))).toBe(
      '- Added 2 new students\n- Recorded 1 payment',
    )
  })

  it('starts empty when nothing happened in the app', () => {
    expect(activityDraft(parseActivity({}))).toBe('')
  })
})

describe('writing a list by hand', () => {
  it('starts the next point after a line with words, and leaves empty ones alone', () => {
    expect(nextBullet('- One')).toBe('- One\n- ')
    expect(nextBullet('- One\n- Two')).toBe('- One\n- Two\n- ')
    expect(nextBullet('One')).toBe('- One\n- ')
    expect(nextBullet('- One\n- ')).toBeNull()
    expect(nextBullet('')).toBeNull()
  })

  it('makes a point of every line that has words', () => {
    expect(asPoints('One\n\n* Two\n• Three\n- ')).toBe('- One\n\n- Two\n- Three\n- ')
    expect(asPoints('-5 degrees')).toBe('- -5 degrees')
    expect(asPoints('')).toBe('')
  })

  it('drops empty bullets and lines from the end only', () => {
    expect(trimBullets('- One\n- \n-\n\n')).toBe('- One')
    expect(trimBullets('- One\n\n- Two')).toBe('- One\n\n- Two')
    expect(trimBullets('Ends with a dash -')).toBe('Ends with a dash -')
    expect(trimBullets('- ')).toBe('')
    expect(trimBullets('- One\n•')).toBe('- One')
  })

  it('is quick on a text with many blank lines in the middle', () => {
    const text = `- One${'\n'.repeat(3000)}- Two`
    expect(trimBullets(`${text}\n- `)).toBe(text)
  })
})
