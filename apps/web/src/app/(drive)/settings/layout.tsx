import { Logo } from '@/components/logo'
import { SettingsNav } from '@/components/settings-nav'

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <section className="flex max-w-2xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <Logo className="h-11 w-11" />
        <h1 className="font-[family-name:var(--font-display)] text-3xl font-medium">Settings</h1>
      </div>
      <SettingsNav />
      {children}
    </section>
  )
}
