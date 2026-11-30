import type { Profile } from '@/lib/drive-api'

type AvatarProfile = Pick<Profile, 'name' | 'initials' | 'avatar' | 'avatarEmoji' | 'avatarVersion'>

/** Photo, emoji, or initials in an accent clay circle. size is the Tailwind size class pair. */
export function ProfileAvatar({ profile, className = 'h-12 w-12 text-lg' }: { profile: AvatarProfile; className?: string }) {
  const base = `clay-pill shrink-0 justify-center bg-[var(--accent)] ${className}`
  if (profile.avatar === 'image') {
    return (
      <span className={base}>
        <img src={`/profile/avatar?v=${encodeURIComponent(profile.avatarVersion)}`} alt="" className="h-full w-full object-cover" />
      </span>
    )
  }
  if (profile.avatar === 'emoji' && profile.avatarEmoji) {
    return (
      <span className={base} role="img" aria-label={profile.name}>
        <span className="leading-none" style={{ fontSize: '1.35em' }} aria-hidden="true">
          {profile.avatarEmoji}
        </span>
      </span>
    )
  }
  return (
    <span className={`${base} font-[family-name:var(--font-display)] font-medium`} aria-label={profile.name} role="img">
      {profile.initials}
    </span>
  )
}
