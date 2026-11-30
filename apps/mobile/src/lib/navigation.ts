import { router } from 'expo-router'
import type { DriveFile, DriveView } from './files'

/** Media list the viewer pages through: a collection, or search results when `q` is set. */
export function openViewer(file: DriveFile, view: DriveView = 'all', q?: string): void {
  router.push({ pathname: '/viewer', params: q ? { id: file.id, view, q } : { id: file.id, view } })
}

export function matchesQuery(file: DriveFile, q: string | undefined): boolean {
  const needle = q?.trim().toLowerCase()
  return !needle || file.name.toLowerCase().includes(needle)
}
