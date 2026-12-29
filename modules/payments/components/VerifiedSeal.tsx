import { useId } from 'react'

/**
 * A round seal in the invoice's navy: "Digitally verified" over a tick, the issuer's name under it. It stands where a
 * printed invoice is signed. Drawn as an SVG so it stays sharp in the PDF and in print.
 */
export function VerifiedSeal({ issuer }: { issuer: string }) {
  // The page holds the invoice twice (on screen and for printing), so each seal needs its own ids.
  const id = useId()
  return (
    <svg className="ttk-verified-seal" viewBox="0 0 100 100" role="img" aria-label={`Digitally verified by ${issuer}`}>
      <defs>
        <path id={`${id}-top`} d="M 16 50 A 34 34 0 0 1 84 50" />
        <path id={`${id}-bottom`} d="M 10 50 A 40 40 0 0 0 90 50" />
      </defs>
      <circle cx="50" cy="50" r="48.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="50" cy="50" r="45.5" fill="none" stroke="currentColor" strokeWidth="0.6" />
      <circle cx="50" cy="50" r="28.5" fill="none" stroke="currentColor" strokeWidth="0.8" />
      <path
        d="M 37 51 L 46.5 60.5 L 64 41"
        fill="none"
        stroke="currentColor"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <text fill="currentColor" textAnchor="middle" aria-hidden="true">
        <textPath href={`#${id}-top`} startOffset="50%">
          Digitally Verified
        </textPath>
      </text>
      <text fill="currentColor" textAnchor="middle" aria-hidden="true">
        <textPath href={`#${id}-bottom`} startOffset="50%">
          {issuer}
        </textPath>
      </text>
    </svg>
  )
}
