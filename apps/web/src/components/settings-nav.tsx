'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { settingsSections } from '@/lib/settings-sections'

export function SettingsNav() {
  const pathname = usePathname()
  const items = [{ href: '/settings', label: 'Overview' }, ...settingsSections]
  return (
    <nav aria-label="Settings sections" className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 py-2">
      {items.map((item) => {
        const active = pathname === item.href
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`clay-pill shrink-0 px-4 py-2.5 text-sm ${active ? 'clay-press bg-[var(--accent)] font-semibold' : 'bg-[var(--clay)]'}`}
          >
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}
