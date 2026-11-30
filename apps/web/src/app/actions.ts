'use server'

import { revalidatePath } from 'next/cache'
import { createDriveFolder, deleteDriveFile, deleteDriveFolder, moveDriveFiles, renameDriveFolder } from '@/lib/drive-api'

export async function deleteAction(formData: FormData): Promise<{ ok: boolean; message: string }> {
  const id = formData.get('id')
  if (typeof id !== 'string' || id.length === 0) {
    return { ok: false, message: 'That file could not be found.' }
  }
  const result = await deleteDriveFile(id)
  if (!result.ok) return { ok: false, message: result.message ?? 'The file was not deleted.' }
  revalidatePath('/')
  return { ok: true, message: 'Deleted.' }
}

type FolderActionResult = { ok: boolean; message: string; folderId?: string }

export async function createFolderAction(name: string): Promise<FolderActionResult> {
  const result = await createDriveFolder(name)
  if (!result.ok) return { ok: false, message: result.message ?? 'The folder was not created.' }
  revalidatePath('/drive')
  return { ok: true, message: 'Folder created.', folderId: result.data?.folder?.id }
}

export async function renameFolderAction(id: string, name: string): Promise<FolderActionResult> {
  const result = await renameDriveFolder(id, name)
  if (!result.ok) return { ok: false, message: result.message ?? 'The folder was not renamed.' }
  revalidatePath('/drive')
  return { ok: true, message: 'Folder renamed.' }
}

export async function deleteFolderAction(id: string): Promise<FolderActionResult> {
  const result = await deleteDriveFolder(id)
  if (!result.ok) return { ok: false, message: result.message ?? 'The folder was not deleted.' }
  revalidatePath('/drive')
  const moved = result.data?.movedFiles ?? 0
  return { ok: true, message: moved > 0 ? `Folder deleted. ${moved} file${moved === 1 ? '' : 's'} moved to My Drive.` : 'Folder deleted.' }
}

export async function moveFilesAction(fileIds: string[], folderId: string | null): Promise<FolderActionResult> {
  if (fileIds.length === 0) return { ok: false, message: 'Choose the files to move.' }
  const result = await moveDriveFiles(fileIds, folderId)
  if (!result.ok) return { ok: false, message: result.message ?? 'The files were not moved.' }
  revalidatePath('/drive')
  return { ok: true, message: 'Moved.' }
}
