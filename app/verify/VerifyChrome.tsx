import Image from 'next/image'
import { ShieldCheck } from 'lucide-react'
import { brandIdentity } from '@/lib/brand-identity'

/**
 * Header and footer shared by every public verification page. globals.css locks html/body scrolling for the
 * dashboard shell, so this page scrolls in its own container (released for printing).
 *
 * The links to /verify are plain <a>, not <Link>: the camera is allowed on that page only (proxy.ts), and a browser
 * keeps the rules of the page it loaded. Without a full load, the scanner opened from a credential page is refused
 * the camera without the visitor ever being asked.
 */
export function VerifyChrome({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-dvh overflow-y-auto flex flex-col bg-[#f4f6f5] text-[#0f172a] print:h-auto print:overflow-visible print:bg-white">
      <header className="border-b border-black/5 bg-white/90 backdrop-blur print:border-0">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3.5">
          <a href="/verify" className="flex items-center gap-2.5 min-w-0">
            <Image
              src={brandIdentity.logoPath}
              alt=""
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-contain"
            />
            <span className="truncate text-sm font-bold">{brandIdentity.displayName}</span>
          </a>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-[#1b7a4b]">
            <ShieldCheck size={15} />
            Credential verification
          </span>
        </div>
      </header>

      <main className="verify-main flex-1 px-5 py-8 sm:py-12 print:p-10">{children}</main>

      <footer className="border-t border-black/5 bg-white/70 print:hidden">
        <div className="mx-auto flex max-w-5xl flex-col gap-2 px-5 py-5 text-[11px] text-[#64748b] sm:flex-row sm:items-center sm:justify-between">
          <p>
            Credentials are checked against the records of {brandIdentity.legalName}. Questions:{' '}
            <a className="underline hover:text-[#0f172a]" href={`mailto:${brandIdentity.supportEmail}`}>
              {brandIdentity.supportEmail}
            </a>
          </p>
          <a href="/verify" className="font-semibold text-[#1b7a4b] hover:underline">
            Verify another credential
          </a>
        </div>
      </footer>
    </div>
  )
}
