'use client'

import { useSyncExternalStore } from 'react'
import { readThemePreference, setThemePreference, THEME_CHANGE_EVENT, type ThemePreference } from '@/lib/theme'

const options: { value: ThemePreference; label: string; hint: string; swatch: [string, string, string] }[] = [
  { value: 'light', label: 'Light', hint: 'Soft clay on pale blue', swatch: ['#e7eef6', '#f6f8fc', '#3e4a5c'] },
  { value: 'dark', label: 'Dark', hint: 'Easy on the eyes at night', swatch: ['#161b24', '#1f2632', '#e3e9f2'] },
  { value: 'system', label: 'System', hint: 'Follow this device', swatch: ['linear-gradient(135deg, #e7eef6 50%, #161b24 50%)', 'linear-gradient(135deg, #f6f8fc 50%, #1f2632 50%)', '#9aa8ba'] },
]

function subscribe(onChange: () => void): () => void {
  window.addEventListener(THEME_CHANGE_EVENT, onChange)
  return () => window.removeEventListener(THEME_CHANGE_EVENT, onChange)
}

export function ThemePicker() {
  const current = useSyncExternalStore(subscribe, readThemePreference, () => 'system' as ThemePreference)

  return (
    <div role="radiogroup" aria-label="Theme" className="grid gap-3 sm:grid-cols-3">
      {options.map((option) => {
        const selected = current === option.value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => setThemePreference(option.value)}
            className={`clay flex flex-col gap-3 p-3 text-left transition-transform ${selected ? 'outline-2 outline-offset-2 outline-[var(--focus)] outline-solid' : ''}`}
          >
            <span
              aria-hidden="true"
              className="flex h-20 items-end gap-2 rounded-[20px] p-3"
              style={{ background: option.swatch[0] }}
            >
              <span className="h-10 flex-1 rounded-2xl" style={{ background: option.swatch[1] }} />
              <span className="h-6 w-6 rounded-full" style={{ background: option.swatch[2] }} />
            </span>
            <span className="px-1">
              <span className="block font-semibold">{option.label}</span>
              <span className="block text-sm text-[var(--muted)]">{option.hint}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
