import type { ReactNode } from 'react'
import { ANDROID_APK_URL } from '@/lib/android-app'

/** Android robot head, sized by the parent font. */
export function AndroidIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M17.6 9.48l1.84-3.18a.38.38 0 0 0-.65-.38l-1.86 3.22A11.4 11.4 0 0 0 12 8.13c-1.77 0-3.43.38-4.93 1.01L5.21 5.92a.38.38 0 0 0-.65.38L6.4 9.48A10.8 10.8 0 0 0 1 18h22a10.8 10.8 0 0 0-5.4-8.52zM7 15.25a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5zm10 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5z" />
    </svg>
  )
}

/** Download link for the Android APK (latest GitHub release). */
export function AndroidAppLink({ className, children }: { className: string; children: ReactNode }) {
  return (
    <a href={ANDROID_APK_URL} className={className} rel="noopener">
      <AndroidIcon />
      {children}
    </a>
  )
}
