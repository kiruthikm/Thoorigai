import { amountInWords, formatINR, rupeesToPaise } from '@/lib/money'
import { brand } from '@/lib/brand'
import { formatIndiaDate } from '@/lib/dates'
import type { Refund } from '@/lib/types'
import { VerifiedSeal } from './VerifiedSeal'

/** Always with paise, so the lines add up to the total. */
const money = (rupees: number) => formatINR(rupeesToPaise(rupees))

/** One half-page copy of a refund receipt, on the same paper as an invoice (invoice-paper.css). */
export function RefundCopy({
  refund,
  gstin,
  qrCode,
  signature,
  digitallyVerified = false,
  copy,
}: {
  refund: Refund
  gstin: string | null
  qrCode: string | null
  signature?: string
  /** The public verification page: a round seal, where the printed receipt is signed. */
  digitallyVerified?: boolean
  copy: string
}) {
  const cancelled = Boolean(refund.cancelledAt)
  // The rate prints only when every invoice had the same one.
  const rates = [...new Set(refund.items.map((item) => item.gstRate))]
  const half = rates.length === 1 ? ` (${rates[0]! / 2}%)` : ''
  const hasGst = refund.cgst + refund.sgst > 0
  return (
    <section className="ttk-invoice-copy" style={cancelled ? { position: 'relative' } : undefined}>
      {cancelled && (
        <div className="ttk-cancelled-stamp" aria-label="This refund is cancelled">
          <span>CANCELLED</span>
        </div>
      )}
      <div className="ttk-invoice-top">
        <div>
          <h2>
            REFUND RECEIPT - {refund.number}
            {cancelled ? ' (CANCELLED)' : ''}
          </h2>
        </div>
        <div className="ttk-copy-col">
          <b>{copy}</b>
          {refund.verificationCode &&
            (qrCode ? (
              <img className="ttk-invoice-qr" src={qrCode} alt="Verification QR code for this refund receipt" />
            ) : (
              <div className="ttk-invoice-qr" />
            ))}
        </div>
      </div>
      <header className="ttk-invoice-brand">
        <div className="ttk-invoice-logo">
          <img src={brand.logoPath} alt={brand.shortName} />
        </div>
        <div>
          <h2>{brand.legalName}</h2>
          <p>{brand.address}</p>
          <p>
            Phone: {brand.phone} | {brand.tagline}
          </p>
          <strong>GST No: {gstin || 'GSTIN not configured'}</strong>
        </div>
      </header>
      <div className="ttk-invoice-meta">
        <span>
          <b>Refunded to:</b> {refund.student || '—'}
        </span>
        <span>
          <b>Mobile:</b> {refund.phone || '—'}
        </span>
        <span>
          <b>ID:</b> TAI-{refund.studentId}
        </span>
        <span>
          <b>Date:</b> {formatIndiaDate(refund.refundDate)}
        </span>
      </div>
      <p className="ttk-course-line">
        <b>Course:</b> {refund.course || '—'}
      </p>
      <div className="ttk-invoice-grid">
        <table>
          <thead>
            <tr>
              <th>S.No</th>
              <th>Particular</th>
              <th>Amount</th>
            </tr>
          </thead>
          <tbody>
            {refund.items.map((item, index) => (
              <tr key={item.invoice}>
                <td>{index + 1}</td>
                <td>
                  Course fee, invoice {item.invoice} ({formatIndiaDate(item.paymentDate)})
                </td>
                <td>{money(item.taxableValue)}</td>
              </tr>
            ))}
            {hasGst && (
              <>
                <tr className="ttk-gst-row">
                  <td />
                  <td>CGST{half}</td>
                  <td>{money(refund.cgst)}</td>
                </tr>
                <tr className="ttk-gst-row">
                  <td />
                  <td>SGST{half}</td>
                  <td>{money(refund.sgst)}</td>
                </tr>
              </>
            )}
            <tr className="ttk-total-row">
              <td />
              <td>Total refunded</td>
              <td>{money(refund.grandTotal)}</td>
            </tr>
          </tbody>
        </table>
        <div className="ttk-payment-aside">
          <span>Refunded by</span>
          <strong>{refund.method}</strong>
          <span>Transaction ID</span>
          <strong>{refund.transactionId || '—'}</strong>
        </div>
      </div>
      <p className="ttk-amount-words">{amountInWords(rupeesToPaise(refund.grandTotal))}</p>
      <div className="ttk-invoice-footer">
        <div className="ttk-invoice-terms">
          <b>Note</b>
          <ol>
            <li>
              This amount was paid earlier on the {refund.items.length === 1 ? 'invoice' : 'invoices'} listed above and
              has been given back.
            </li>
            {hasGst && <li>The GST shown is the GST charged on that amount.</li>}
          </ol>
        </div>
        {digitallyVerified ? (
          <VerifiedSeal issuer={brand.displayName} />
        ) : (
          <div className="ttk-authorized">
            {signature && <img className="ttk-signature" src={signature} alt="Authorized signature" />}
            Authorized Signature
          </div>
        )}
      </div>
    </section>
  )
}
