import { PageRise } from '@/components/page-rise'
import { ProfileEditor } from '@/components/profile-editor'
import { getProfile } from '@/lib/drive-api'

export default async function ProfileSettingsPage() {
  const profile = await getProfile()
  if (!profile.ok || !profile.data) {
    return (
      <p className="clay px-6 py-5 text-lg" role="alert">
        {profile.message ?? 'Your profile could not be loaded.'}
      </p>
    )
  }
  return (
    <PageRise>
      <ProfileEditor initial={profile.data} />
    </PageRise>
  )
}
