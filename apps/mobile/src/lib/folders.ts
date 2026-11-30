import type { Folder } from './api'
import type { DriveFile } from './files'

export const MAX_FOLDER_NAME = 64

/** Trimmed name with inner whitespace collapsed, or null when empty or too long (same rule as the API). */
export function cleanFolderName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  return name.length > 0 && name.length <= MAX_FOLDER_NAME ? name : null
}

/** Files filed in one folder, never deleted ones. */
export function filesInFolder(files: DriveFile[], folderId: string): DriveFile[] {
  return files.filter((file) => file.status !== 'DELETED' && file.folderId === folderId)
}

/** The user folder a file sits in, or null when it is only in My Drive. */
export function folderOf(file: DriveFile, folders: Folder[]): Folder | null {
  return folders.find((folder) => folder.id === file.folderId) ?? null
}

export const folderTints = ['#d9e0ff', '#e7e4f8', '#ddefe8', '#f8e6dc']
