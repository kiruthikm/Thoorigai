// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, within } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { CertificateArtwork, type CertificateArtworkProps } from '@/modules/certificates/components/CertificateArtwork'

afterEach(cleanup)

const props: CertificateArtworkProps = {
  studentName: 'Sample Intern',
  courseName: 'Data Engineering',
  startDate: '2026-09-01',
  endDate: '2026-09-29',
  issueDate: '2026-09-30',
  certificateId: 'TAI-PS-2026-0001',
  skills: ['SQL', 'Data Pipelines'],
  studio: 'product',
  programType: 'internship',
  duration: '4-week',
}

const sentence = (container: HTMLElement) => container.querySelector('.cert-body')?.textContent

describe('certificate wording by studio', () => {
  it('words an internship, names the studio and writes Sep', () => {
    const { container } = render(<CertificateArtwork {...props} />)
    const paper = within(container)
    expect(container.querySelector('.cert-studio')).toHaveTextContent('Product Studio')
    expect(container.querySelector('.cert-title')).toHaveTextContent('INTERNSHIP')
    expect(sentence(container)).toBe(
      'has successfully completed a 4-week internship in Data Engineering at ThoorigAI Infotech – Product Studio from 01 Sep 2026 to 29 Sep 2026.',
    )
    expect(paper.getByText('4-week').tagName).toBe('B')
    expect(container).toHaveTextContent('During the internship, the intern demonstrated')
    expect(paper.getByText('Internship Mentor')).toBeInTheDocument()
    expect(paper.getByText('30 Sep 2026')).toBeInTheDocument()
  })

  it('words a course completion', () => {
    const { container } = render(
      <CertificateArtwork
        {...props}
        courseName="Data Science & AI"
        studio="learning"
        programType="course"
        duration="3-month"
      />,
    )
    expect(container.querySelector('.cert-title')).toHaveTextContent('COMPLETION')
    expect(sentence(container)).toContain(
      'has successfully completed the 3-month Data Science & AI Program at ThoorigAI Infotech – Learning Studio',
    )
    expect(within(container).getByText('Trainer', { selector: '.sig-role' })).toBeInTheDocument()
  })

  it('leaves the duration out when there is none, and says "an" before 8', () => {
    const { container, rerender } = render(<CertificateArtwork {...props} duration="" />)
    expect(sentence(container)).toContain('completed an internship in Data Engineering')
    rerender(<CertificateArtwork {...props} duration="8-week" />)
    expect(sentence(container)).toContain('completed an 8-week internship')
  })

  it('keeps the original wording on a certificate issued before studios', () => {
    const { container } = render(<CertificateArtwork {...props} studio={null} programType={null} duration={null} />)
    expect(container.querySelector('.cert-studio')).toBeNull()
    expect(container.querySelector('.cert-title')).toHaveTextContent('COMPLETION')
    expect(sentence(container)).toContain(
      'has successfully completed the Data Engineering Program at ThoorigAI Infotech LLP from 01 Sept 2026',
    )
    expect(within(container).getByText('Trainer', { selector: '.sig-role' })).toBeInTheDocument()
  })
})
