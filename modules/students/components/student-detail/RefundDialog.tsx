'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ModalFrame } from '@/components/shared/ModalFrame'
import { apiErrorMessage, errorMessage } from '@/lib/api/error-message'
import { fetchWithMfa } from '@/lib/auth/mfa-prompt'
import { indiaToday } from '@/lib/dates'
import { exactMoney } from '@/lib/formatters'
import { useDialog } from '@/lib/hooks/useDialog'
import { rupeesToPaise } from '@/lib/money'
import { ALL_PAYMENT_METHODS } from '@/lib/payment-methods'
import { refundHref } from '@/lib/refunds'
import type { Student } from '@/lib/types'

const FIELD_LABEL = 'block text-xs font-bold text-[var(--text)]'
const FIELD_CONTROL =
  'mt-1.5 h-10 w-full rounded-full border border-[var(--border)] bg-[var(--panel)] px-3.5 text-xs text-[var(--text)] focus:border-[var(--g1)] focus:outline-none focus:ring-1 focus:ring-[var(--g1)]'

/** Gives money back to a student who dropped out. The whole paid amount is filled in; the receipt opens afterwards. */
export function RefundDialog({
  student,
  method: lastMethod,
  onClose,
}: {
  student: Student
  /** How they last paid, picked to start with. */
  method?: string
  onClose: () => void
}) {
  const router = useRouter()
  const dialogRef = useRef<HTMLDivElement>(null)
  useDialog(true, onClose, dialogRef)
  const today = indiaToday()
  const [amount, setAmount] = useState(String(student.paid))
  const [method, setMethod] = useState(
    ALL_PAYMENT_METHODS.some((item) => item === lastMethod) ? lastMethod! : ALL_PAYMENT_METHODS[0],
  )
  const [date, setDate] = useState(today)
  const [transactionId, setTransactionId] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The same details sent twice (a retry, a double tap) are one refund.
  const sent = useRef<{ key: string; body: string } | null>(null)

  const kept = (rupeesToPaise(student.paid) - rupeesToPaise(Number(amount) || 0)) / 100

  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (kept < 0) {
      setError(`They have paid ${exactMoney(student.paid)}. The refund cannot be more than that.`)
      return
    }
    const body = JSON.stringify({
      registerId: student.registerId,
      amount: Number(amount),
      method,
      date,
      transactionId: transactionId.trim() || undefined,
      reason: reason.trim(),
    })
    if (sent.current?.body !== body) sent.current = { key: crypto.randomUUID(), body }
    setSaving(true)
    setError(null)
    try {
      const res = await fetchWithMfa('/api/refunds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': sent.current.key },
        body,
      })
      const json = await res.json().catch(() => null)
      if (!res.ok) throw new Error(apiErrorMessage(json, 'Could not record the refund.'))
      router.push(refundHref((json as { data: { number: string } }).data.number))
      router.refresh()
    } catch (err) {
      setError(errorMessage(err, 'Could not record the refund.'))
      setSaving(false)
    }
  }

  return (
    <ModalFrame
      dialogRef={dialogRef}
      ariaLabel="Record a refund"
      title="Record a refund"
      subtitle={`${student.name} · TAI-${student.registerId}`}
      icon={<Undo2 size={18} aria-hidden="true" />}
      onClose={onClose}
      closeDisabled={saving}
      solid
    >
      <form onSubmit={save} className="flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
        <label className={FIELD_LABEL}>
          Amount to give back (₹)
          <input
            type="number"
            inputMode="decimal"
            required
            min="0.01"
            max={student.paid}
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className={FIELD_CONTROL}
          />
          <span className="mt-1.5 block text-[11px] font-normal text-[var(--mute)]">
            {kept > 0
              ? `Paid ${exactMoney(student.paid)}. You keep ${exactMoney(kept)}.`
              : `Paid ${exactMoney(student.paid)}, all of it given back.`}
          </span>
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className={FIELD_LABEL}>
            Refunded by
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={FIELD_CONTROL}>
              {ALL_PAYMENT_METHODS.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className={FIELD_LABEL}>
            Refund date
            <input
              type="date"
              required
              min="2020-01-01"
              max={today}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={FIELD_CONTROL}
            />
          </label>
        </div>

        {method !== 'Cash' && (
          <label className={FIELD_LABEL}>
            Transaction ID (optional)
            <input
              type="text"
              maxLength={100}
              value={transactionId}
              onChange={(e) => setTransactionId(e.target.value)}
              className={FIELD_CONTROL}
            />
          </label>
        )}

        <label className={FIELD_LABEL}>
          Reason
          <textarea
            rows={2}
            required
            minLength={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1.5 w-full rounded-[14px] border border-[var(--border)] bg-[var(--panel)] px-3.5 py-2.5 text-xs text-[var(--text)] focus:border-[var(--g1)] focus:outline-none focus:ring-1 focus:ring-[var(--g1)]"
          />
        </label>

        <p className="text-xs text-[var(--mute)]">
          The GST on this amount is taken back too. The receipt opens when you save.
        </p>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-500/20 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-[#b53c37]"
          >
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex justify-end gap-3 border-t border-[var(--border)] pt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
            className="min-h-9 rounded-full px-4 text-xs font-semibold"
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="btn-primary min-h-9 px-4 text-xs">
            {saving ? 'Saving…' : 'Record refund'}
          </Button>
        </div>
      </form>
    </ModalFrame>
  )
}
