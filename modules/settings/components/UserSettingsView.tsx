'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  AlertCircle,
  Briefcase,
  Building,
  CheckCircle2,
  Clock,
  Globe,
  IdCard,
  Mail,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react'
import type { Role, UserContactDetails, UserMetadata } from '@/lib/types'
import { Card } from '@/components/ui/Card'
import { PillButton } from '@/components/ui/PillButton'
import { apiErrorMessage } from '@/lib/api/error-message'
import { SignOutEverywhere } from '@/components/SignOutEverywhere'
import { ChangePasswordCard } from './ChangePasswordCard'
import { SignatureCard } from './SignatureCard'
import { GithubCard } from '@/modules/github/components/GithubCard'
import type { GithubResult, GithubSettings } from '@/modules/github/types'
import {
  COMMON_TIMEZONES,
  type ContactKey,
  type CustomField,
  type DetailKey,
  type FormErrors,
  type SettingsForm,
  formFromProfile,
  hasChanges,
  newFieldId,
  payloadFromForm,
  validateForm,
} from '../user-settings-form'
import { joinName } from '@/lib/profile-fields'
import { can, roleLabels } from '@/lib/auth/permissions'
import { formatIndiaDate } from '@/lib/dates'

type SavedProfile = {
  fullName: string
  contactDetails?: UserContactDetails
  metadata?: UserMetadata
}

type UserSettingsViewProps = {
  initialProfile: SavedProfile & {
    id: string
    role: Role
    createdAt: string | null
    /** The address used to sign in; not editable here. */
    signInEmail: string | null
  }
  /** Left out where the GitHub app is not set up: then the section is not shown. */
  github?: GithubSettings | null
  /** How connecting went, when the person has just come back from GitHub. */
  githubResult?: GithubResult
  /** Commits of today, counted after a sync; null when they could not be. */
  commitsToday?: number | null
}

const inputBase =
  'w-full py-2.5 text-xs rounded-full border bg-[var(--panel)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--g1)] transition-colors'

function inputClass(hasError: boolean, withIcon = false) {
  return `${inputBase} ${withIcon ? 'pl-9 pr-3.5' : 'px-3.5'} ${hasError ? 'border-[var(--danger)]' : 'border-[var(--border)]'}`
}

/** Validation responses carry the useful message in error.details[0]. */
function saveErrorMessage(body: unknown): string {
  const details = (body as { error?: { details?: { message?: string }[] } } | null)?.error?.details
  return details?.[0]?.message || apiErrorMessage(body, 'Could not save your settings.')
}

function roleLabel(role: Role) {
  return roleLabels[role]
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <p id={id} className="mt-1 pl-3 text-[11px] font-medium text-[var(--danger)]">
      {message}
    </p>
  )
}

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'contact', label: 'Contact' },
  { id: 'work', label: 'Work details' },
  { id: 'signature', label: 'Signature' },
  { id: 'github', label: 'GitHub' },
  { id: 'security', label: 'Security' },
] as const

type SectionId = (typeof SECTIONS)[number]['id']

/** Space kept between the pinned card and a section jumped to. */
const JUMP_GAP = 20

/**
 * The page is one long scroll; the links in the pinned card jump to a section and show which one is in view. The
 * section is also in the address (#signature), so a link can open the page there.
 */
function useSectionScroll() {
  const cardRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<SectionId>('account')
  // After a jump the chosen link stays lit, even for a last section too short to reach the top, until the person
  // scrolls again.
  const jumped = useRef(false)

  /** How much of the scroll area the pinned card covers: nothing on a screen too short for it to be pinned. */
  const covered = () => {
    const card = cardRef.current
    const scroller = document.getElementById('main-content')
    if (!card || !scroller) return 0
    const { position, top } = getComputedStyle(card)
    // A sticky element rests inside its scroller's padding.
    return position === 'sticky'
      ? card.offsetHeight + parseFloat(top) + parseFloat(getComputedStyle(scroller).paddingTop)
      : 0
  }

  const scrollToElement = useCallback((element: HTMLElement | null, smooth: boolean) => {
    const scroller = document.getElementById('main-content')
    if (!element || !scroller?.scrollTo) return
    const offset = element.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    // The first section goes right to the top, so the page title is back in view too.
    const top = element.id === SECTIONS[0].id ? 0 : scroller.scrollTop + offset - covered() - JUMP_GAP
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    scroller.scrollTo({
      top,
      behavior: smooth && !calm ? 'smooth' : 'instant',
    })
  }, [])

  const jumpTo = useCallback(
    (id: SectionId, smooth = true) => {
      jumped.current = true
      setActive(id)
      scrollToElement(document.getElementById(id), smooth)
    },
    [scrollToElement],
  )

  useEffect(() => {
    const read = () => {
      const section = SECTIONS.find(({ id }) => `#${id}` === window.location.hash)
      if (section) jumpTo(section.id, false)
    }
    read()
    window.addEventListener('hashchange', read)
    return () => window.removeEventListener('hashchange', read)
  }, [jumpTo])

  useEffect(() => {
    const scroller = document.getElementById('main-content')
    if (!scroller) return
    const release = () => {
      jumped.current = false
    }
    const onScroll = () => {
      if (jumped.current) return
      const top = scroller.getBoundingClientRect().top + covered()
      const room = scroller.clientHeight - covered()
      const longest = scroller.scrollHeight - scroller.clientHeight
      const left = longest - scroller.scrollTop
      // The line a section must pass to count as in view. It moves down over the last stretch, so the final sections
      // get their turn although the page ends before they reach the top.
      const line = top + JUMP_GAP * 2 + room * Math.max(0, 1 - left / Math.max(1, Math.min(room, longest)))
      const passed = SECTIONS.filter(({ id }) => {
        const element = document.getElementById(id)
        return element && element.getBoundingClientRect().top <= line
      })
      setActive((passed.at(-1) ?? SECTIONS[0]).id)
    }
    const inputs = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    scroller.addEventListener('scroll', onScroll, { passive: true })
    inputs.forEach((name) => scroller.addEventListener(name, release, { passive: true, capture: true }))
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      inputs.forEach((name) => scroller.removeEventListener(name, release, { capture: true }))
    }
  }, [])

  return { cardRef, active, jumpTo, scrollToElement }
}

function SectionNav({
  sections,
  active,
  onJump,
}: {
  sections: readonly (typeof SECTIONS)[number][]
  active: SectionId
  onJump: (id: SectionId) => void
}) {
  const navRef = useRef<HTMLElement>(null)

  // On a phone the links scroll sideways: keep the lit one in sight.
  useEffect(() => {
    const nav = navRef.current
    const link = nav?.querySelector<HTMLElement>('[aria-current]')
    if (!nav || !link) return
    const left = link.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft
    nav.scrollTo?.({ left: left - (nav.clientWidth - link.offsetWidth) / 2 })
  }, [active])

  return (
    <nav
      ref={navRef}
      aria-label="Settings sections"
      className="flex gap-1 overflow-x-auto p-1 -m-1 [scrollbar-width:none]"
    >
      {sections.map((section) => {
        const current = section.id === active
        return (
          <a
            key={section.id}
            href={`#${section.id}`}
            aria-current={current ? 'true' : undefined}
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey) return
              event.preventDefault()
              window.history.replaceState(window.history.state, '', `#${section.id}`)
              onJump(section.id)
            }}
            className={`inline-flex min-h-9 shrink-0 items-center rounded-full px-4 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              current ? 'bg-white/25 text-white' : 'text-white/80 hover:bg-white/10 hover:text-white'
            }`}
          >
            {section.label}
          </a>
        )
      })}
    </nav>
  )
}

function SectionHeader({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-8 h-8 rounded-full bg-[var(--panel)] text-[var(--g1)] border border-[var(--border)] flex items-center justify-center">
        {icon}
      </div>
      <div>
        <h3 className="text-sm font-bold text-[var(--ink)]">{title}</h3>
        <p className="text-xs text-[var(--mute)]">{description}</p>
      </div>
    </div>
  )
}

export function UserSettingsView({ initialProfile, github, githubResult, commitsToday }: UserSettingsViewProps) {
  const router = useRouter()
  const [saved, setSaved] = useState<SettingsForm>(() => formFromProfile(initialProfile))
  const [form, setForm] = useState<SettingsForm>(saved)
  const [saving, setSaving] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [successMsg, setSuccessMsg] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const { cardRef, active, jumpTo, scrollToElement } = useSectionScroll()
  const fullName = joinName(form)
  const sections = SECTIONS.filter(({ id }) => id !== 'github' || github)

  // Back from GitHub: show how it went, and take the result out of the address so a reload does not repeat it.
  useEffect(() => {
    if (!githubResult) return
    window.history.replaceState(window.history.state, '', `${window.location.pathname}#github`)
    jumpTo('github', false)
  }, [githubResult, jumpTo])

  const dirty = useMemo(() => hasChanges(form, saved), [form, saved])
  const errors: FormErrors = useMemo(() => validateForm(form), [form])
  const errorCount = Object.keys(errors).length
  // Required/format messages appear after the first save attempt; custom-field clashes show at once.
  const shownError = (id: string) => (submitted || id.startsWith('custom') ? errors[id] : undefined)

  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const setName = (part: Partial<Pick<SettingsForm, 'firstName' | 'lastName'>>) => setForm((f) => ({ ...f, ...part }))
  const setContact = (key: ContactKey, value: string) =>
    setForm((f) => ({ ...f, contact: { ...f.contact, [key]: value } }))
  const setDetail = (key: DetailKey, value: string) =>
    setForm((f) => ({ ...f, details: { ...f.details, [key]: value } }))
  const setCustom = (custom: (fields: CustomField[]) => CustomField[]) =>
    setForm((f) => ({ ...f, custom: custom(f.custom) }))

  const handleReset = () => {
    setForm(saved)
    setSubmitted(false)
    setErrorMsg('')
    setSuccessMsg('')
  }

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    setErrorMsg('')
    setSuccessMsg('')
    if (errorCount > 0) {
      // Take the person to the first problem, wherever they pressed Save.
      const field = Object.keys(errors)
        .map((id) => document.getElementById(`settings-${id}`))
        .find((element) => element !== null)
      scrollToElement(field ?? document.getElementById('work'), true)
      field?.focus({ preventScroll: true })
      setErrorMsg(
        errorCount === 1 ? 'Fix the highlighted field to save.' : `Fix the ${errorCount} highlighted fields to save.`,
      )
      return
    }

    setSaving(true)
    try {
      const res = await fetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadFromForm(form)),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(saveErrorMessage(data))

      const profile = (data as { profile?: SavedProfile } | null)?.profile
      const next = profile ? formFromProfile(profile) : form
      setSaved(next)
      setForm(next)
      setSubmitted(false)
      setSuccessMsg('Your settings were saved.')
      setTimeout(() => setSuccessMsg(''), 5000)
      // The header shows the name from the server; refresh it.
      router.refresh()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save your settings.')
    } finally {
      setSaving(false)
    }
  }

  const textField = (
    id: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: {
      icon?: React.ReactNode
      type?: string
      placeholder?: string
      maxLength?: number
      autoComplete?: string
      required?: boolean
      wide?: boolean
      mono?: boolean
    } = {},
  ) => {
    const error = shownError(id)
    return (
      <div className={options.wide ? 'sm:col-span-2' : undefined}>
        <label htmlFor={`settings-${id}`} className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
          {label}
          {options.required && <span className="text-[var(--danger)]"> *</span>}
        </label>
        <div className="relative">
          {options.icon && (
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mute)]">{options.icon}</span>
          )}
          <input
            id={`settings-${id}`}
            type={options.type ?? 'text'}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={options.placeholder}
            maxLength={options.maxLength ?? 200}
            autoComplete={options.autoComplete ?? 'off'}
            required={options.required}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `settings-${id}-error` : undefined}
            className={`${inputClass(Boolean(error), Boolean(options.icon))}${options.mono ? ' font-mono' : ''}`}
          />
        </div>
        <FieldError id={`settings-${id}-error`} message={error} />
      </div>
    )
  }

  const timezoneOptions: string[] = (COMMON_TIMEZONES as readonly string[]).includes(form.details.timezone)
    ? [...COMMON_TIMEZONES]
    : [form.details.timezone, ...COMMON_TIMEZONES]

  return (
    <div className="space-y-6 pb-16">
      {/* Profile summary and section links: stay on screen while the page scrolls. */}
      <div ref={cardRef} className="pinned-header z-[31] rounded-b-[26px]">
        <div
          className="relative overflow-hidden rounded-[26px] p-4 sm:px-8 sm:py-6 text-white shadow-md"
          style={{ background: 'var(--g-hero)' }}
        >
          <div className="relative z-10 space-y-4">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-11 h-11 text-lg sm:w-14 sm:h-14 sm:text-xl shrink-0 rounded-2xl bg-white/20 flex items-center justify-center text-white font-extrabold shadow-inner border border-white/30 backdrop-blur-xs">
                  {(fullName || 'U').charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg sm:text-2xl font-extrabold tracking-tight text-white truncate">
                      {fullName || 'Your profile'}
                    </h2>
                    <span className="inline-flex items-center text-xs font-semibold text-white/90">
                      <Shield size={11} className="inline mr-1" />
                      {roleLabel(initialProfile.role)}
                    </span>
                  </div>
                  {initialProfile.signInEmail && (
                    <p className="text-xs text-white/85 mt-1 truncate">{initialProfile.signInEmail}</p>
                  )}
                </div>
              </div>

              <div className="hidden sm:flex items-center gap-2 text-xs text-white/90 font-medium">
                <Clock size={14} />
                <span>Member since {formatIndiaDate(initialProfile.createdAt)}</span>
              </div>
            </div>
            <SectionNav sections={sections} active={active} onJump={jumpTo} />
          </div>
        </div>
      </div>

      <div className="space-y-6">
        <form id="user-settings-form" onSubmit={handleSave} noValidate className="space-y-6">
          {/* Account */}
          <Card id="account" className="p-6 sm:p-7 space-y-6">
            <div className="border-b border-[var(--border)] pb-4">
              <SectionHeader
                icon={<User size={16} />}
                title="Account"
                description="Your name as it appears across the app, in the audit log and on documents."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {textField('firstName', 'First name', form.firstName, (firstName) => setName({ firstName }), {
                placeholder: 'e.g. Priya',
                autoComplete: 'given-name',
                required: true,
              })}
              {textField('lastName', 'Last name', form.lastName, (lastName) => setName({ lastName }), {
                placeholder: 'e.g. Raman',
                autoComplete: 'family-name',
              })}
            </div>
            {/* Read-only facts, with how each one changes. */}
            <dl className="grid grid-cols-1 gap-5 border-t border-[var(--border)] pt-5 text-xs sm:grid-cols-2">
              <div>
                <dt className="font-semibold text-[var(--ink)]">Role</dt>
                <dd className="mt-1 text-[var(--mute)]">
                  <span className="font-semibold text-[var(--ink)]">{roleLabel(initialProfile.role)}</span>
                  <br />
                  Your role is set by an admin.{' '}
                  {can(initialProfile.role, 'users', 'read') ? (
                    <Link href="/settings/users" className="font-semibold text-[var(--g1)] hover:underline">
                      Manage roles
                    </Link>
                  ) : (
                    'Ask an admin if it needs to change.'
                  )}
                </dd>
              </div>
              <div>
                <dt className="font-semibold text-[var(--ink)]">Sign-in email</dt>
                <dd className="mt-1 text-[var(--mute)]">
                  <span className="font-semibold text-[var(--ink)] break-all">
                    {initialProfile.signInEmail ?? 'Not available'}
                  </span>
                  <br />
                  Used to sign in and for password resets. It can&apos;t be changed here.
                </dd>
              </div>
            </dl>
          </Card>

          {/* Contact details */}
          <Card id="contact" className="p-6 sm:p-7 space-y-6">
            <div className="border-b border-[var(--border)] pb-4">
              <SectionHeader
                icon={<Phone size={16} />}
                title="Contact details"
                description="How the academy can reach you. Visible to admins."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {textField('phone', 'Phone', form.contact.phone, (v) => setContact('phone', v), {
                icon: <Phone size={14} />,
                type: 'tel',
                placeholder: '+91 98765 43210',
                autoComplete: 'tel',
                maxLength: 25,
              })}
              {textField('altPhone', 'Alternate phone', form.contact.altPhone, (v) => setContact('altPhone', v), {
                icon: <Phone size={14} />,
                type: 'tel',
                placeholder: '+91 91234 56789',
                maxLength: 25,
              })}
              {textField('email', 'Contact email', form.contact.email, (v) => setContact('email', v), {
                icon: <Mail size={14} />,
                type: 'email',
                placeholder: 'If different from your sign-in email',
                autoComplete: 'email',
                maxLength: 254,
              })}
              {textField('city', 'City', form.contact.city, (v) => setContact('city', v), {
                icon: <MapPin size={14} />,
                placeholder: 'e.g. Madurai, Tamil Nadu',
                autoComplete: 'address-level2',
              })}
              {textField('address', 'Work address', form.contact.address, (v) => setContact('address', v), {
                placeholder: 'Branch or office address',
                maxLength: 500,
                wide: true,
              })}
              <fieldset className="sm:col-span-2 border-t border-[var(--border)] pt-5">
                <legend className="sr-only">Emergency contact</legend>
                <h4 aria-hidden="true" className="mb-3 text-xs font-bold text-[var(--ink)]">
                  Emergency contact
                </h4>
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
                  {textField(
                    'emergencyName',
                    'Name',
                    form.contact.emergencyName,
                    (v) => setContact('emergencyName', v),
                    { placeholder: 'e.g. Ravi Kumar' },
                  )}
                  {textField(
                    'emergencyRelation',
                    'Relation',
                    form.contact.emergencyRelation,
                    (v) => setContact('emergencyRelation', v),
                    { placeholder: 'e.g. Father' },
                  )}
                  {textField(
                    'emergencyPhone',
                    'Phone number',
                    form.contact.emergencyPhone,
                    (v) => setContact('emergencyPhone', v),
                    { type: 'tel', placeholder: '+91 98765 43210', maxLength: 25 },
                  )}
                </div>
              </fieldset>
              {/* Notes are only set by older versions; shown so they can still be edited or cleared. */}
              {(form.contact.notes || saved.contact.notes) && (
                <div className="sm:col-span-2">
                  <label htmlFor="settings-notes" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                    Notes
                  </label>
                  <textarea
                    id="settings-notes"
                    rows={2}
                    maxLength={1000}
                    value={form.contact.notes}
                    onChange={(e) => setContact('notes', e.target.value)}
                    className="w-full px-4 py-3 text-xs rounded-2xl border border-[var(--border)] bg-[var(--panel)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--g1)] transition-colors"
                  />
                </div>
              )}
            </div>
          </Card>

          {/* Work details and custom fields */}
          <Card id="work" className="p-6 sm:p-7 space-y-6">
            <div className="border-b border-[var(--border)] pb-4">
              <SectionHeader
                icon={<Sparkles size={16} />}
                title="Work details"
                description="Your department, title and staff ID, plus any extra fields you want on record."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {textField('department', 'Department', form.details.department, (v) => setDetail('department', v), {
                icon: <Building size={14} />,
                placeholder: 'e.g. Training, Accounts, Admissions',
              })}
              {textField('designation', 'Job title', form.details.designation, (v) => setDetail('designation', v), {
                icon: <Briefcase size={14} />,
                placeholder: 'e.g. Lead Instructor',
                autoComplete: 'organization-title',
              })}
              {textField('employeeId', 'Staff ID', form.details.employeeId, (v) => setDetail('employeeId', v), {
                icon: <IdCard size={14} />,
                placeholder: 'e.g. EMP-2026-088',
                maxLength: 50,
                mono: true,
              })}

              <div>
                <label htmlFor="settings-timezone" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                  Time zone
                </label>
                <div className="relative">
                  <Globe
                    size={14}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--mute)] pointer-events-none"
                  />
                  <select
                    id="settings-timezone"
                    value={form.details.timezone}
                    onChange={(e) => setDetail('timezone', e.target.value)}
                    className={`${inputClass(false, true)} appearance-none cursor-pointer`}
                  >
                    {timezoneOptions.map((zone) => (
                      <option key={zone} value={zone}>
                        {zone.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label htmlFor="settings-bio" className="block text-xs font-semibold text-[var(--ink)] mb-1.5">
                  Bio
                </label>
                <textarea
                  id="settings-bio"
                  rows={3}
                  maxLength={1000}
                  value={form.details.bio}
                  onChange={(e) => setDetail('bio', e.target.value)}
                  placeholder="A short description of your role and responsibilities"
                  className="w-full px-4 py-3 text-xs rounded-2xl border border-[var(--border)] bg-[var(--panel)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--g1)] transition-colors"
                />
                <p className="mt-1 pr-2 text-right text-[11px] text-[var(--mute)]">{form.details.bio.length}/1000</p>
              </div>
            </div>

            {/* Custom fields */}
            <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h4 className="text-xs font-bold text-[var(--ink)]">Custom fields</h4>
                  <p className="text-[11px] text-[var(--mute)]">
                    Extra details as name and value, e.g. qualification or blood_group.
                  </p>
                </div>
                <PillButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setCustom((fields) => [...fields, { id: newFieldId(), key: '', value: '' }])}
                  icon={<Plus size={13} />}
                  disabled={form.custom.length >= 30}
                >
                  Add field
                </PillButton>
              </div>

              {form.custom.length === 0 ? (
                <p className="p-4 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--panel)] text-center text-xs text-[var(--mute)]">
                  No custom fields.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {form.custom.map((field, index) => {
                    const error = shownError(`custom:${field.id}`)
                    const update = (patch: Partial<CustomField>) =>
                      setCustom((fields) => fields.map((item) => (item.id === field.id ? { ...item, ...patch } : item)))
                    return (
                      <li key={field.id}>
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            aria-label={`Custom field ${index + 1} name`}
                            placeholder="Name"
                            value={field.key}
                            maxLength={50}
                            onChange={(e) => update({ key: e.target.value })}
                            aria-invalid={error ? true : undefined}
                            className={`sm:w-1/3 font-mono ${inputClass(Boolean(error))}`}
                          />
                          <div className="flex items-center gap-2 flex-1">
                            <input
                              type="text"
                              aria-label={`Custom field ${index + 1} value`}
                              placeholder="Value"
                              value={field.value}
                              maxLength={1000}
                              onChange={(e) => update({ value: e.target.value })}
                              className={inputClass(false)}
                            />
                            <button
                              type="button"
                              onClick={() => setCustom((fields) => fields.filter((item) => item.id !== field.id))}
                              className="p-2 text-[var(--mute)] hover:text-[var(--danger)] hover:bg-[var(--panel)] rounded-full transition-colors cursor-pointer"
                              aria-label={`Remove ${field.key.trim() || `custom field ${index + 1}`}`}
                              title="Remove field"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                        <FieldError id={`custom-${field.id}-error`} message={error} />
                      </li>
                    )
                  })}
                </ul>
              )}
              <FieldError id="custom-error" message={errors.custom} />
            </div>
          </Card>
        </form>

        <section id="signature" aria-labelledby="signature-heading" className="space-y-3">
          <div>
            <h2 id="signature-heading" className="text-base font-bold text-[var(--ink)]">
              Signature
            </h2>
            <p className="text-xs text-[var(--mute)]">
              Used on the documents an admin allows it on.
              {can(initialProfile.role, 'signatures', 'manage') && (
                <>
                  {' '}
                  To approve your team&apos;s signatures,{' '}
                  <Link href="/settings/signatures" className="font-semibold text-[var(--g1)] hover:underline">
                    open Signatures
                  </Link>
                  .
                </>
              )}
            </p>
          </div>
          <SignatureCard isAdmin={initialProfile.role === 'admin'} />
        </section>

        {github && (
          <section id="github" aria-labelledby="github-heading" className="space-y-3">
            <div>
              <h2 id="github-heading" className="text-base font-bold text-[var(--ink)]">
                GitHub
              </h2>
              <p className="text-xs text-[var(--mute)]">
                Optional. Offers your commits as ready-made lines in Daily updates. Nobody else sees them until you
                post.
              </p>
            </div>
            <GithubCard github={github} result={githubResult} commitsToday={commitsToday} />
          </section>
        )}

        <section id="security" aria-labelledby="security-heading" className="space-y-3">
          <div>
            <h2 id="security-heading" className="text-base font-bold text-[var(--ink)]">
              Security
            </h2>
            <p className="text-xs text-[var(--mute)]">Your password and where you are signed in.</p>
          </div>
          <ChangePasswordCard />
          <SignOutEverywhere />
        </section>

        {/* Only there while something is unsaved (or was just saved), wherever the page is scrolled. */}
        <div aria-live="polite" className="sticky bottom-4 z-20">
          {(dirty || saving) && (
            <div className="pinned-solid panel flex flex-wrap items-center justify-between gap-3 px-5 py-3 shadow-lg">
              {errorMsg ? (
                <p role="alert" className="flex min-w-0 items-center gap-2 text-xs font-medium text-[var(--danger)]">
                  <AlertCircle size={15} className="shrink-0" />
                  {errorMsg}
                </p>
              ) : (
                <p className="text-xs font-medium text-[var(--ink)]">You have unsaved changes.</p>
              )}
              <div className="flex items-center gap-2">
                <PillButton
                  type="button"
                  variant="ghost"
                  onClick={handleReset}
                  disabled={saving}
                  icon={<RotateCcw size={13} />}
                >
                  Discard
                </PillButton>
                <PillButton
                  type="submit"
                  form="user-settings-form"
                  variant="primary"
                  disabled={saving}
                  icon={<Save size={14} />}
                >
                  {saving ? 'Saving…' : 'Save changes'}
                </PillButton>
              </div>
            </div>
          )}
          {!dirty && !saving && successMsg && (
            <div className="pinned-solid panel px-5 py-3 shadow-lg">
              <p role="status" className="flex items-center gap-2 text-xs font-medium text-[var(--g1b)]">
                <CheckCircle2 size={15} className="shrink-0" />
                {successMsg}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
