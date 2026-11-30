import type { Metadata } from 'next'
import Link from 'next/link'
import { AndroidAppLink } from '@/components/android-app-link'
import { Logo } from '@/components/logo'
import { ANDROID_APP_NOTE, ANDROID_RELEASES_URL } from '@/lib/android-app'

export const metadata: Metadata = { title: 'Download Pocket for Android' }

const steps = [
  <>
    Tap <strong>Download APK</strong>, or open the GitHub release page and tap <code>pocket-android.apk</code> under
    Assets.
  </>,
  <>Open the downloaded file from your notifications or the Downloads folder.</>,
  <>
    If Android blocks it, allow <strong>Install unknown apps</strong> for your browser or Files app in Settings.
  </>,
  <>
    Tap <strong>Install</strong>.
  </>,
  <>Open Pocket and sign in with Telegram.</>,
]

/** Public page (no sign-in needed): Android APK and the GitHub release it comes from. iOS is not available yet. */
export default function DownloadPage() {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-6xl items-center p-3 sm:p-8">
      <section className="mx-auto flex w-full max-w-md flex-col gap-4 sm:gap-5">
        <Link
          href="/"
          className="clay-pill w-fit bg-[var(--clay)] px-3.5 py-2 font-[family-name:var(--font-mono)] text-xs font-medium text-[var(--ink)]"
        >
          ← Back to Home
        </Link>

        <header className="clay flex items-center gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <Logo className="h-12 w-12 shrink-0 sm:h-14 sm:w-14" />
          <div className="min-w-0">
            <p className="truncate font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">Pocket for Android</p>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-medium sm:text-3xl">Download the app</h1>
          </div>
        </header>

        <div className="clay flex flex-col gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <AndroidAppLink className="clay-press flex items-center justify-center gap-2 rounded-2xl bg-[var(--mint)] px-4 py-3 text-sm font-medium">
            Download APK
          </AndroidAppLink>
          <a
            href={ANDROID_RELEASES_URL}
            rel="noopener"
            className="clay-press flex items-center justify-center rounded-2xl bg-[var(--clay)] px-4 py-3 text-sm"
          >
            View release on GitHub ↗
          </a>
          <p className="text-center font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{ANDROID_APP_NOTE}</p>
        </div>

        <div className="clay flex flex-col gap-3 px-4 py-4 sm:px-6 sm:py-5">
          <h2 className="font-[family-name:var(--font-display)] text-xl font-medium">How to download &amp; install</h2>
          <ol className="flex flex-col gap-2.5">
            {steps.map((step, index) => (
              <li key={index} className="flex gap-3 text-sm text-[var(--muted)]">
                <span className="clay-pill flex h-6 w-6 shrink-0 items-center justify-center bg-[var(--accent)] font-[family-name:var(--font-mono)] text-[11px] text-[var(--ink)]">
                  {index + 1}
                </span>
                <span className="pt-0.5 [&_code]:font-[family-name:var(--font-mono)] [&_code]:text-[var(--ink)] [&_strong]:font-medium [&_strong]:text-[var(--ink)]">
                  {step}
                </span>
              </li>
            ))}
          </ol>
          <p className="border-t border-[rgba(62,74,92,0.08)] pt-3 text-xs text-[var(--muted)]">
            Updates arrive automatically inside the app. You only need a new APK once in a while.
          </p>
        </div>
      </section>
    </div>
  )
}
