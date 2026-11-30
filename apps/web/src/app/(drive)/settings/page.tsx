import Link from 'next/link'
import { PageRise } from '@/components/page-rise'
import { ProfileAvatar } from '@/components/profile-avatar'
import { settingsSections } from '@/lib/settings-sections'
import { getProfile } from '@/lib/drive-api'

export default async function SettingsPage() {
  const profile = await getProfile()

  return (
    <PageRise>
      <div className="flex flex-col gap-4">
        <Link data-rise="" href="/settings/profile" className="clay clay-press flex items-center gap-4 px-4 py-4 sm:px-6 sm:py-5">
          {profile.ok && profile.data ? (
            <>
              <ProfileAvatar profile={profile.data} className="h-16 w-16 text-2xl" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-[family-name:var(--font-display)] text-2xl font-medium">{profile.data.name}</span>
                <span className="block text-sm text-[var(--muted)]">Edit your name and avatar</span>
              </span>
            </>
          ) : (
            <span className="flex-1 text-[var(--muted)]">{profile.message ?? 'Your profile could not be loaded.'}</span>
          )}
          <span aria-hidden="true" className="text-xl text-[var(--muted)]">›</span>
        </Link>

        <div data-rise="" className="clay flex flex-col gap-1 p-2 sm:p-3">
          {settingsSections.slice(1).map((section) => (
            <SectionRow key={section.href} {...section} />
          ))}
          <SectionRow href="/developer" label="Developer" hint="API, architecture and source" tint="var(--field)" />
        </div>
      </div>
    </PageRise>
  )
}

function SectionRow({ href, label, hint, tint }: { href: string; label: string; hint: string; tint: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-[22px] px-3 py-3 transition-colors hover:bg-[var(--field)]">
      <span className="clay-pill h-10 w-10 shrink-0" style={{ background: tint }} aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{label}</span>
        <span className="block text-sm text-[var(--muted)]">{hint}</span>
      </span>
      <span aria-hidden="true" className="text-xl text-[var(--muted)]">›</span>
    </Link>
  )
}
