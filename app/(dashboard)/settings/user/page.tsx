import type { Metadata } from 'next'
import { getCurrentProfile } from '@/lib/auth/current-profile'
import { createClient } from '@/lib/supabase/server'
import { jsonObject } from '@/lib/supabase/relations'
import { UserSettingsView } from '@/modules/settings/components/UserSettingsView'
import { countMyCommitsToday, getGithubSettings } from '@/modules/github/service'
import { GITHUB_RESULTS } from '@/modules/github/types'
import type { Role, UserContactDetails, UserMetadata } from '@/lib/types'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = { title: 'Preferences' }

export default async function UserSettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const result = GITHUB_RESULTS.find((name) => name === params.github)
  // GitHub adds this when the person asked an organisation's owner for its repositories: nothing was chosen yet.
  const githubResult = result === 'connected' && params.setup_action === 'request' ? 'requested' : result
  const current = await getCurrentProfile()
  const supabase = await createClient()

  const [{ data: profile }, { data: auth }, github, commitsToday] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, full_name, role, created_at, contact_details, metadata')
      .eq('id', current.id)
      .maybeSingle(),
    supabase.auth.getUser(),
    // An extra: the rest of the settings must open even if this cannot be read.
    getGithubSettings().catch(() => null),
    githubResult === 'today' ? countMyCommitsToday().catch(() => null) : null,
  ])

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mute)] mb-1">SETTINGS</p>
        <h1 className="text-3xl font-extrabold tracking-tight text-[var(--text-heading)]">User settings</h1>
        <p className="text-sm text-[var(--mute)] mt-1">Your name, contact and work details, password and sessions.</p>
      </div>
      <UserSettingsView
        initialProfile={{
          id: current.id,
          fullName: profile?.full_name ?? current.fullName ?? '',
          role: (profile?.role as Role) || current.role,
          createdAt: profile?.created_at ?? null,
          signInEmail: auth.user?.email ?? null,
          contactDetails: jsonObject(profile?.contact_details) as UserContactDetails,
          metadata: jsonObject(profile?.metadata) as UserMetadata,
        }}
        github={github}
        githubResult={githubResult}
        commitsToday={commitsToday}
      />
    </div>
  )
}
