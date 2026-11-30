import type { PickedFile } from './files'

/** The parts of an expo-share-intent file this app uses. */
export interface SharedFileInput {
  path: string | null
  fileName: string | null
  mimeType: string | null
  size: number | null
}

/**
 * Files shared into Pocket from another app (Android share sheet), held until the upload screen
 * is open and the user is signed in. Kept outside React so it survives the trip through sign-in.
 */
let pending: PickedFile[] = []
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

export function queueShared(files: PickedFile[]): void {
  if (files.length === 0) return
  pending = [...pending, ...files]
  emit()
}

/** Hands the waiting files to the upload screen and empties the inbox. */
export function takeShared(): PickedFile[] {
  const files = pending
  pending = []
  if (files.length) emit()
  return files
}

export function sharedCount(): number {
  return pending.length
}

export function subscribeShared(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Maps shared files to upload-queue entries; `sizeOf` reads the size when the sender did not give one. */
export function sharedToPicked(files: SharedFileInput[], sizeOf: (path: string) => number): PickedFile[] {
  return files.flatMap((file) => {
    if (!file.path) return []
    const name = file.fileName || decodeURIComponent(file.path.split('/').pop() || '') || 'shared-file'
    return [{ uri: file.path, name, size: file.size ?? sizeOf(file.path), mimeType: file.mimeType ?? undefined }]
  })
}
