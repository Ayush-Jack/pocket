import type { DriveFile } from './files'

export type GridRow<T> =
  | { type: 'header'; key: string; title: string }
  | { type: 'row'; key: string; items: T[] }

const DAY_MS = 24 * 60 * 60 * 1000
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
}

function parse(value: string | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** "Today", "Yesterday", "Mon, 30 Nov", or "30 Nov 2025" for other years. Null date: "Recent". */
export function dayTitle(value: string | undefined, now: Date = new Date()): string {
  const date = parse(value)
  if (!date) return 'Recent'
  const diff = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Yesterday'
  const day = `${date.getDate()} ${MONTHS[date.getMonth()]}`
  if (date.getFullYear() === now.getFullYear()) return `${WEEKDAYS[date.getDay()]}, ${day}`
  return `${day} ${date.getFullYear()}`
}

/** Viewer title: date and time, e.g. { date: "1 Nov", time: "9:04 pm" }. */
export function dateTime(value: string | undefined): { date: string; time: string } | null {
  const date = parse(value)
  if (!date) return null
  const hours = date.getHours()
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return {
    date: `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}`,
    time: `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'am' : 'pm'}`,
  }
}

/**
 * Flattens files (already newest first from the API) into date headers and rows of `columns`
 * tiles, so the grid can be one virtualized list with fixed-height rows.
 */
export function buildGridRows<T extends Pick<DriveFile, 'id' | 'createdAt'>>(files: T[], columns: number, now: Date = new Date()): GridRow<T>[] {
  const rows: GridRow<T>[] = []
  let title: string | null = null
  let current: T[] = []
  const flush = () => {
    if (current.length) rows.push({ type: 'row', key: `row-${current[0].id}`, items: current })
    current = []
  }
  for (const file of files) {
    const next = dayTitle(file.createdAt, now)
    if (next !== title) {
      flush()
      title = next
      rows.push({ type: 'header', key: `h-${next}-${file.id}`, title: next })
    }
    current.push(file)
    if (current.length === columns) flush()
  }
  flush()
  return rows
}

/** 7 -> "0:07", 89 -> "1:29", 3723 -> "1:02:03". */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}
