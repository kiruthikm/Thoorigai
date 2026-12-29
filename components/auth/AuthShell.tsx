'use client'

import React from 'react'
import Image from 'next/image'
import { brand } from '@/lib/brand'

interface AuthShellProps {
  children: React.ReactNode
  /** A wider card, for a form with two columns. */
  wide?: boolean
}

/**
 * The frame of the sign-in and sign-up pages. globals.css locks html/body scrolling for the dashboard shell, so this
 * is exactly one screen tall and scrolls by itself: any taller, and the end of a long form could not be reached.
 */
export function AuthShell({ children, wide = false }: AuthShellProps) {
  return (
    <main className="h-dvh w-full flex flex-col items-center py-6 px-4 sm:px-6 relative bg-slate-100 selection:bg-[#1f7d52] selection:text-white overflow-x-hidden overflow-y-auto">
      {/* Dots and two soft glows. They stay put behind the card and never add to the scrolling. */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        <div
          className="absolute inset-0 opacity-40"
          style={{
            backgroundImage: 'radial-gradient(rgba(15, 23, 42, 0.12) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
        <div
          className="absolute -top-32 -left-32 w-96 h-96 rounded-full opacity-20 blur-3xl"
          style={{ background: '#1f7d52' }}
        />
        <div
          className="absolute -bottom-32 -right-32 w-96 h-96 rounded-full opacity-15 blur-3xl"
          style={{ background: '#34ad77' }}
        />
      </div>

      {/* Main Single Box Card */}
      <div
        className={`w-full ${wide ? 'max-w-xl' : 'max-w-md'} my-auto shrink-0 rounded-2xl sm:rounded-3xl border border-slate-200/90 bg-white p-5 sm:p-7 md:p-8 shadow-[0_20px_50px_-12px_rgba(15,23,42,0.12)] relative z-10 transition-all`}
      >
        {/* Logo at Top */}
        <div className="flex justify-center mb-3 sm:mb-4">
          <Image
            src={brand.logoPath}
            alt={`${brand.shortName} logo`}
            width={88}
            height={88}
            priority
            className="logo-plate w-16 h-16 sm:w-18 sm:h-18 rounded-2xl p-1 object-contain"
          />
        </div>

        {children}
      </div>
    </main>
  )
}
