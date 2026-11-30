import { PageRise } from '@/components/page-rise'
import { ThemePicker } from '@/components/theme-picker'

export default function AppearanceSettingsPage() {
  return (
    <PageRise>
      <div className="flex flex-col gap-4">
        <h2 data-rise="" className="font-[family-name:var(--font-display)] text-2xl font-medium">Appearance</h2>
        <p data-rise="" className="text-[var(--muted)]">Saved in this browser. The Android app has its own setting.</p>
        <div data-rise="">
          <ThemePicker />
        </div>
      </div>
    </PageRise>
  )
}
