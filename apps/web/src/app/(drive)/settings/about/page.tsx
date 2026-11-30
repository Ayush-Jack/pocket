import Link from 'next/link'
import { AndroidIcon } from '@/components/android-app-link'
import { PageRise } from '@/components/page-rise'

export default function AboutSettingsPage() {
  return (
    <PageRise>
      <div className="flex flex-col gap-4">
        <h2 data-rise="" className="font-[family-name:var(--font-display)] text-2xl font-medium">About</h2>
        <article data-rise="" className="clay flex flex-col gap-2 px-4 py-4 sm:px-6 sm:py-5">
          <p className="font-[family-name:var(--font-display)] text-xl">Pocket</p>
          <p className="text-[var(--muted)]">
            Your files stay in your own Telegram Saved Messages. Pocket keeps only the list of files, your folders and
            your profile, so you can browse them on the web and on Android.
          </p>
        </article>
        <div data-rise="" className="flex flex-wrap gap-3">
          <Link href="/download" className="clay-pill flex items-center gap-2 bg-[var(--mint)] px-4 py-3 text-sm">
            <AndroidIcon />
            Android app
          </Link>
          <Link href="/developer" className="clay-pill bg-[var(--lilac)] px-4 py-3 text-sm">
            Developer
          </Link>
        </div>
      </div>
    </PageRise>
  )
}
