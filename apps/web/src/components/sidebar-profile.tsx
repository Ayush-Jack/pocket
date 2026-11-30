import Link from 'next/link'
import { ProfileAvatar } from '@/components/profile-avatar'
import { getProfile } from '@/lib/drive-api'

/** Avatar in the sidebar header; opens the profile settings. Renders nothing if the profile fails. */
export async function SidebarProfile() {
  const profile = await getProfile()
  if (!profile.ok || !profile.data) return null
  return (
    <Link href="/settings/profile" aria-label={`Profile: ${profile.data.name}`} title={profile.data.name} className="shrink-0">
      <ProfileAvatar profile={profile.data} className="h-11 w-11 text-base" />
    </Link>
  )
}
