'use server'

import { revalidatePath } from 'next/cache'
import {
  clearProfileAvatar,
  createDriveFolder,
  deleteDriveFile,
  deleteDriveFolder,
  moveDriveFiles,
  renameDriveFolder,
  updateProfile,
  uploadProfilePhoto,
  type Profile,
} from '@/lib/drive-api'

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

type ProfileActionResult = { ok: boolean; message: string; profile?: Profile }

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
const MAX_PHOTO_BYTES = 5 * 1024 * 1024

function profileResult(result: { ok: boolean; data?: Profile; message?: string }, done: string, failed: string): ProfileActionResult {
  if (!result.ok || !result.data) return { ok: false, message: result.message ?? failed }
  // The sidebar shows the avatar, so refresh every page under the app layout.
  revalidatePath('/', 'layout')
  return { ok: true, message: done, profile: result.data }
}

export async function saveProfileNameAction(name: string | null): Promise<ProfileActionResult> {
  const result = await updateProfile({ displayName: name })
  return profileResult(result, name ? 'Name saved.' : 'Using your Telegram name.', 'Your name was not saved.')
}

export async function setProfileEmojiAction(emoji: string): Promise<ProfileActionResult> {
  return profileResult(await updateProfile({ avatarEmoji: emoji }), 'Avatar updated.', 'The emoji was not saved.')
}

export async function uploadProfilePhotoAction(formData: FormData): Promise<ProfileActionResult> {
  const photo = formData.get('photo')
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, message: 'Choose a photo.' }
  if (!PHOTO_TYPES.includes(photo.type)) return { ok: false, message: 'Use a JPEG, PNG, WebP or GIF photo.' }
  if (photo.size > MAX_PHOTO_BYTES) return { ok: false, message: 'Use a photo under 5 MB.' }
  const result = await uploadProfilePhoto(await photo.arrayBuffer(), photo.type)
  return profileResult(result, 'Photo updated.', 'The photo was not saved.')
}

export async function resetProfileAvatarAction(): Promise<ProfileActionResult> {
  return profileResult(await clearProfileAvatar(), 'Back to your initials.', 'The avatar was not reset.')
}
