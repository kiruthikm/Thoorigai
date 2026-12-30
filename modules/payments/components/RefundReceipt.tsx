'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Ban, Printer, ShieldCheck } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { InvoiceLink } from '@/components/shared/InvoiceLink'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import { fetchWithMfa } from '@/lib/auth/mfa-prompt'
import { brand } from '@/lib/brand'
import { formatIndiaDate } from '@/lib/dates'
import { exactMoney } from '@/lib/formatters'
import { invoicePdfName } from '@/lib/invoice-number'
import { useSignatories } from '@/lib/hooks/useSignatories'
import type { Refund } from '@/lib/types'
import { RefundCopy } from './RefundCopy'

const PAPER_W = 794
const PAPER_H = 562
const SECONDARY = 'edit-btn !border !border-[var(--border)] !bg-[var(--card)] !text-[var(--ink)]'

/** A refund receipt with its details, for printing; admins can cancel one recorded by mistake. */
export function RefundReceipt({
  refund,
  gstin,
  canCancel,
}: {
  refund: Refund
  gstin: string | null
  /** Admins only, like cancelling an invoice. */
  canCancel: boolean
}) {
  const router = useRouter()
  const containerRef = useRef<HTMLElement>(null)
  const [scale, setScale] = useState(1)
  const [qrCode, setQrCode] = useState<string | null>(null)
  const signatories = useSignatories('invoice')
  const [pickedSigner, setPickedSigner] = useState<string | null>(null)
  const signer = pickedSigner ?? signatories[0]?.name ?? ''
  const signature = refund.cancelledAt ? undefined : signatories.find((s) => s.name === signer)?.image
  const verifyUrl = refund.verificationCode ? `${brand.verifyBaseUrl}/verify/${refund.verificationCode}` : null

  // The browser names a saved PDF after the page title.
  const pdfName = invoicePdfName(refund.student, refund.number)
  useEffect(() => {
    const previous = document.title
    document.title = pdfName
    return () => {
      document.title = previous
    }
  }, [pdfName])

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(entry.contentRect.width / PAPER_W, entry.contentRect.height / PAPER_H, 1))
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!verifyUrl) return
    let current = true
    import('qrcode')
      .then(({ default: QRCode }) => QRCode.toDataURL(verifyUrl, { width: 120, margin: 1 }))
      .then((url) => {
        if (current) setQrCode(url)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [verifyUrl])

  const paper = { refund, gstin, qrCode, signature }
  return (
    <div className="preview-page">
      <div className="preview-layout">
        <aside className="edit-sidebar edit-sidebar-light">
          <div className="edit-sidebar-header edit-sidebar-header-light invoice-editor-header">
            <Button variant="secondary" size="sm" onClick={() => router.back()}>
              <ArrowLeft size={16} aria-hidden="true" />
              Back
            </Button>
            <h1 className="edit-form-heading">Refund receipt</h1>
          </div>

          <div className="edit-sidebar-body invoice-editor-body">
            <dl className="space-y-3 text-xs text-[var(--mute)] [&_dd]:mt-0.5 [&_dd]:text-sm [&_dd]:font-semibold [&_dd]:text-[var(--text)]">
              <div>
                <dt>Student</dt>
                <dd>
                  <Link href={`/students/${refund.studentId}`} className="hover:underline">
                    {refund.student}
                  </Link>
                </dd>
              </div>
              <div>
                <dt>Refunded</dt>
                <dd>
                  {exactMoney(refund.grandTotal)} on {formatIndiaDate(refund.refundDate)}
                </dd>
              </div>
              <div>
                <dt>Reason</dt>
                <dd className="[overflow-wrap:anywhere]">{refund.reason}</dd>
              </div>
              <div>
                <dt>{refund.items.length === 1 ? 'Invoice' : 'Invoices'}</dt>
                <dd className="flex flex-wrap gap-x-4">
                  {refund.items.map((item) => (
                    <InvoiceLink key={item.invoice} invoice={item.invoice} />
                  ))}
                </dd>
              </div>
            </dl>
            {signatories.length > 0 && !refund.cancelledAt && (
              <label className="edit-label mt-4">
                Signed by
                <select
                  value={signer}
                  onChange={(e) => setPickedSigner(e.target.value)}
                  className="edit-input edit-input-light"
                >
                  {signatories.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  <option value="">No signature</option>
                </select>
              </label>
            )}
          </div>

          <div className="edit-sidebar-actions">
            <div className="edit-actions-row">
              <Button
                variant="default"
                className="edit-btn !bg-[var(--g1)] !text-white hover:!bg-[var(--g1b)]"
                onClick={() => window.print()}
              >
                <Printer size={16} className="mr-2" aria-hidden="true" /> Print / PDF
              </Button>
              {verifyUrl && !refund.cancelledAt && (
                <a
                  href={verifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: 'secondary', className: SECONDARY })}
                >
                  <ShieldCheck size={16} className="mr-2" aria-hidden="true" /> Verify link
                </a>
              )}
            </div>
            <CancelRefund refund={refund} canCancel={canCancel} />
          </div>
        </aside>

        <main
          className="preview-document-container"
          ref={containerRef}
          style={{ '--scale': scale } as React.CSSProperties}
        >
          <div className="preview-scaler-wrapper ttk-invoice-scaler">
            <div className="preview-scaler-content ttk-invoice-scaler-content">
              <article className="ttk-invoice-paper" id="invoice-paper">
                <RefundCopy {...paper} copy="Customer Copy" />
                <RefundCopy {...paper} copy="Office Copy" />
              </article>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}

function CancelRefund({ refund, canCancel }: { refund: Refund; canCancel: boolean }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (refund.cancelledAt) {
    return (
      <p className="mt-2 text-xs font-semibold text-[var(--danger)]">
        Cancelled on {formatIndiaDate(refund.cancelledAt)}
        {refund.cancelReason ? `: ${refund.cancelReason}` : ''}
      </p>
    )
  }
  if (!canCancel) return null
  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="mt-2 text-[var(--danger)]" onClick={() => setOpen(true)}>
        <Ban size={14} className="mr-1" aria-hidden="true" /> Cancel this refund
      </Button>
    )
  }

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await fetchWithMfa('/api/refunds/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refundId: refund.id, reason }),
      })
      if (!res.ok) throw new Error(apiErrorMessage(await res.json().catch(() => null), 'Could not cancel the refund.'))
      setOpen(false)
      router.refresh()
    } catch (err) {
      setError(errorMessage(err, 'Could not cancel the refund.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-2 space-y-2">
      <label className="edit-label">
        Reason for cancelling
        <textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          rows={2}
          maxLength={500}
          className="edit-input edit-input-light"
        />
      </label>
      <p className="text-[11px] text-[var(--mute)]">
        Only for a refund recorded by mistake. The {exactMoney(refund.grandTotal)} counts as paid again, and the receipt
        keeps its number but stops verifying. This cannot be undone.
      </p>
      {error && (
        <p role="alert" className="text-xs text-[var(--danger)]">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          variant="default"
          size="sm"
          className="!bg-[var(--g1)] !text-white hover:!bg-[var(--g1b)]"
          disabled={busy || reason.trim().length < 3}
          onClick={submit}
        >
          {busy ? 'Cancelling…' : 'Confirm cancel'}
        </Button>
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => setOpen(false)}>
          Keep refund
        </Button>
      </div>
    </div>
  )
}
