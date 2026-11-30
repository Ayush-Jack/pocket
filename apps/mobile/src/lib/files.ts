import { MAX_UPLOAD_BYTES } from '@telegram-drive/types'

export { MAX_UPLOAD_BYTES }

/** Mirrors DriveFile in apps/web/src/lib/drive-api.ts. */
export interface DriveFile {
  id: string
  name: string
  mimeType: string
  size: number
  status: string
  thumbnailStatus: string
  folderId: string | null
  /** ISO upload time; older gateways don't send it yet. */
  createdAt?: string
}

/** Mirrors Account in apps/web/src/lib/drive-api.ts. */
export interface Account {
  userId: string
  telegramUserId: string
  folderId: string
  folderName: string
}

export type DriveView = 'all' | 'photos' | 'videos' | 'documents'

export const views: { id: DriveView; label: string }[] = [
  { id: 'all', label: 'All files' },
  { id: 'photos', label: 'Photos' },
  { id: 'videos', label: 'Videos' },
  { id: 'documents', label: 'Documents' },
]

export function toView(value: unknown): DriveView {
  return views.some((item) => item.id === value) ? (value as DriveView) : 'all'
}

export function isMedia(mimeType: string): boolean {
  return mimeType.startsWith('image/') || mimeType.startsWith('video/')
}

export function matchesView(mimeType: string, view: DriveView): boolean {
  if (view === 'photos') return mimeType.startsWith('image/')
  if (view === 'videos') return mimeType.startsWith('video/')
  if (view === 'documents') return !isMedia(mimeType)
  return true
}

/** Files shown in a view: never deleted ones, same rule as the web board. */
export function visibleFiles(files: DriveFile[], view: DriveView): DriveFile[] {
  return files.filter((file) => file.status !== 'DELETED' && matchesView(file.mimeType, view))
}

export function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / (1024 * 1024)).toFixed(1)} MB`
  return `${(size / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function fileExt(name: string): string {
  if (!name.includes('.')) return 'FILE'
  return name.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'
}

export interface PickedFile {
  uri: string
  name: string
  size: number
  mimeType?: string
}

/** Splits a selection the way the web upload form does: empty and >2 GB files are refused up front. */
export function splitBySize<T extends { size: number }>(list: T[]): { allowed: T[]; tooBig: T[] } {
  return {
    allowed: list.filter((file) => file.size > 0 && file.size <= MAX_UPLOAD_BYTES),
    tooBig: list.filter((file) => file.size > MAX_UPLOAD_BYTES),
  }
}

export function itemCount(count: number): string {
  return count === 1 ? '1 item' : `${count} items`
}

/**
 * Upload progress as 0..1, or null when it moved less than 1% since `last`
 * (progress events can fire hundreds of times; this keeps re-renders cheap).
 */
export function nextProgress(last: number, sent: number, total: number): number | null {
  if (total <= 0) return null
  const fraction = Math.min(1, Math.max(0, sent / total))
  return fraction - last >= 0.01 || (fraction === 1 && last < 1) ? fraction : null
}
