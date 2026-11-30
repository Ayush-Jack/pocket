import { PrismaClient } from '@prisma/client'
import { buildFileReference } from './file-reference'

const ROOT_FOLDER_NAME = 'My Drive'

export interface SignedInAccount {
  telegramUserId: string
  username: string | null
  firstName: string
  lastName: string | null
}

export interface StoredAccount {
  userId: string
  telegramUserId: string
  folderId: string
  folderName: string
}

export function createMetadataClient(): PrismaClient {
  return new PrismaClient()
}

export async function saveSignedInAccount(
  prisma: PrismaClient,
  account: SignedInAccount,
  dataDirectory: string,
): Promise<StoredAccount> {
  const user = await prisma.user.upsert({
    where: { telegramUserId: account.telegramUserId },
    update: {
      username: account.username,
      firstName: account.firstName,
      lastName: account.lastName,
    },
    create: {
      telegramUserId: account.telegramUserId,
      username: account.username,
      firstName: account.firstName,
      lastName: account.lastName,
    },
  })

  await prisma.telegramSession.upsert({
    where: { userId: user.id },
    update: {
      dataDirectory,
      authState: 'authorizationStateReady',
      lastReadyAt: new Date(),
    },
    create: {
      userId: user.id,
      dataDirectory,
      authState: 'authorizationStateReady',
      lastReadyAt: new Date(),
    },
  })

  const existingFolder = await prisma.folder.findFirst({
    where: { userId: user.id, parentId: null, name: ROOT_FOLDER_NAME },
  })
  const folder = existingFolder ?? await prisma.folder.create({
    data: { userId: user.id, name: ROOT_FOLDER_NAME },
  })

  return {
    userId: user.id,
    telegramUserId: user.telegramUserId,
    folderId: folder.id,
    folderName: folder.name,
  }
}

export interface PublicFile {
  id: string
  name: string
  mimeType: string
  size: number
  status: string
  thumbnailStatus: string
  folderId: string | null
  /** Upload time (ISO 8601), so clients can group files by date. */
  createdAt: string
}

export interface StoredFile extends PublicFile {
  telegramChatId: string
  telegramMessageId: string
  telegramFileId: string
  telegramRemoteId: string | null
  thumbnailFileId: string | null
  thumbnailMimeType: string | null
}

export async function getAccount(
  prisma: PrismaClient,
  telegramUserId: string,
): Promise<StoredAccount | null> {
  const user = await prisma.user.findUnique({
    where: { telegramUserId },
    include: {
      folders: { where: { parentId: null, name: ROOT_FOLDER_NAME }, take: 1 },
    },
  })
  const folder = user?.folders[0]
  if (!user || !folder) return null
  return {
    userId: user.id,
    telegramUserId: user.telegramUserId,
    folderId: folder.id,
    folderName: folder.name,
  }
}

export async function listFiles(prisma: PrismaClient, userId: string): Promise<PublicFile[]> {
  const files = await prisma.file.findMany({
    where: { userId, status: { not: 'DELETED' } },
    orderBy: { createdAt: 'desc' },
  })
  return files.map(toPublicFile)
}

export async function getFileForUser(
  prisma: PrismaClient,
  userId: string,
  fileId: string,
): Promise<StoredFile | null> {
  const file = await prisma.file.findFirst({
    where: { id: fileId, userId, status: { not: 'DELETED' } },
  })
  if (!file) return null
  return {
    ...toPublicFile(file),
    telegramChatId: file.telegramChatId,
    telegramMessageId: file.telegramMessageId,
    telegramFileId: file.telegramFileId,
    telegramRemoteId: file.telegramRemoteId,
    thumbnailFileId: file.thumbnailFileId,
    thumbnailMimeType: file.thumbnailMimeType,
  }
}

export interface RemoteSavedFile {
  chatId: string
  messageId: string
  fileId: string
  remoteId: string | null
  uniqueId?: string | null
  name: string
  mimeType: string
  size: number
}

function normalizeSyncedName(name: string): string {
  const stripped = name.replace(/^[0-9a-f]{16}-/i, '')
  return stripped.length > 0 ? stripped : name
}

function fileSignature(name: string, size: number | bigint): string {
  return `${normalizeSyncedName(name).toLowerCase()}::${String(size)}`
}

export async function syncSavedMessagesFiles(
  prisma: PrismaClient,
  userId: string,
  folderId: string,
  remoteFiles: RemoteSavedFile[],
  scan: { complete: boolean },
): Promise<void> {
  const existing = await prisma.file.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      name: true,
      size: true,
      status: true,
      telegramMessageId: true,
      telegramRemoteId: true,
    },
  })

  const liveDocs = remoteFiles.map((doc) => ({
    ...doc,
    name: normalizeSyncedName(doc.name),
  }))

  const liveMessageIds = new Set(liveDocs.map((doc) => doc.messageId))
  const liveRemoteIds = new Set(
    liveDocs.map((doc) => doc.remoteId).filter((id): id is string => typeof id === 'string' && id.length > 0),
  )
  const liveSignatures = new Set(liveDocs.map((doc) => fileSignature(doc.name, doc.size)))

  // 1. Mark DB records as DELETED if they were deleted directly in Telegram Saved Messages,
  //    and collapse duplicate active rows for the same file. Absence only counts after a
  //    complete scan: a partial scan never saw older messages, so it can't prove they are gone.
  const keptActiveSignature = new Set<string>()
  const keptActiveMessageId = new Set<string>()
  const idsToDelete: string[] = []

  for (const row of existing) {
    if (row.status === 'DELETED') continue
    const sig = fileSignature(row.name, row.size)
    const existsInTelegram =
      liveMessageIds.has(row.telegramMessageId) ||
      (row.telegramRemoteId != null && liveRemoteIds.has(row.telegramRemoteId)) ||
      liveSignatures.has(sig)

    if (!existsInTelegram) {
      if (scan.complete) idsToDelete.push(row.id)
      continue
    }

    if (keptActiveMessageId.has(row.telegramMessageId) || keptActiveSignature.has(sig)) {
      idsToDelete.push(row.id)
      continue
    }

    keptActiveMessageId.add(row.telegramMessageId)
    keptActiveSignature.add(sig)
  }

  if (idsToDelete.length > 0) {
    await prisma.file.updateMany({
      where: { id: { in: idsToDelete } },
      data: { status: 'DELETED' },
    })
  }

  // 2. Refresh active rows after cleanup and insert any new Saved Messages files.
  const activeRows = existing.filter((row) => row.status !== 'DELETED' && !idsToDelete.includes(row.id))
  const byMessageId = new Map(activeRows.map((row) => [row.telegramMessageId, row]))
  const bySignature = new Map(activeRows.map((row) => [fileSignature(row.name, row.size), row]))
  const knownRemoteIds = new Set(
    activeRows
      .map((row) => row.telegramRemoteId)
      .filter((id): id is string => typeof id === 'string' && id.length > 0),
  )
  // Newest first, so a message id with several deleted rows restores the latest one.
  const deletedByMessageId = new Map<string, (typeof existing)[number]>()
  for (const row of existing) {
    if (row.status === 'DELETED' && !deletedByMessageId.has(row.telegramMessageId)) {
      deletedByMessageId.set(row.telegramMessageId, row)
    }
  }

  const seenLiveUnique = new Set<string>()
  for (const doc of [...liveDocs].reverse()) {
    const sig = fileSignature(doc.name, doc.size)
    const dedupeKey = doc.uniqueId ? `u:${doc.uniqueId}` : `s:${sig}`
    if (seenLiveUnique.has(dedupeKey)) continue
    seenLiveUnique.add(dedupeKey)

    const matched = byMessageId.get(doc.messageId) ?? bySignature.get(sig)
    if (matched) {
      const updates: {
        name?: string
        telegramMessageId?: string
        telegramRemoteId?: string
      } = {}
      if (matched.name !== doc.name) updates.name = doc.name
      if (matched.telegramMessageId !== doc.messageId) updates.telegramMessageId = doc.messageId
      if (doc.remoteId && matched.telegramRemoteId !== doc.remoteId) updates.telegramRemoteId = doc.remoteId
      if (Object.keys(updates).length > 0) {
        await prisma.file.update({
          where: { id: matched.id },
          data: updates,
        })
      }
      continue
    }

    if (doc.remoteId && knownRemoteIds.has(doc.remoteId)) continue

    // The exact message is still in Saved Messages, so the row was marked DELETED by an earlier
    // sync, not by a Pocket delete (which deletes the Telegram message first, and message ids
    // are never reused). Restore it, keeping its folder.
    const wronglyDeleted = deletedByMessageId.get(doc.messageId)
    if (wronglyDeleted) {
      await prisma.file.update({
        where: { id: wronglyDeleted.id },
        data: {
          status: 'UPLOADED',
          name: doc.name,
          ...(doc.remoteId ? { telegramRemoteId: doc.remoteId } : {}),
        },
      })
      const restored = { ...wronglyDeleted, name: doc.name, status: 'UPLOADED' as const }
      deletedByMessageId.delete(doc.messageId)
      byMessageId.set(doc.messageId, restored)
      bySignature.set(sig, restored)
      if (doc.remoteId) knownRemoteIds.add(doc.remoteId)
      continue
    }

    const created = await createUploadedFile(prisma, userId, folderId, {
      name: doc.name,
      mimeType: doc.mimeType,
      size: doc.size,
      telegramChatId: doc.chatId,
      telegramMessageId: doc.messageId,
      telegramFileId: doc.fileId,
      telegramRemoteId: doc.remoteId,
      status: 'UPLOADED',
    })
    const createdRow = {
      id: created.id,
      name: created.name,
      size: BigInt(created.size),
      status: 'UPLOADED' as const,
      telegramMessageId: doc.messageId,
      telegramRemoteId: doc.remoteId,
    }
    byMessageId.set(doc.messageId, createdRow)
    bySignature.set(sig, createdRow)
    if (doc.remoteId) knownRemoteIds.add(doc.remoteId)
  }
}

export async function createUploadedFile(
  prisma: PrismaClient,
  userId: string,
  folderId: string,
  input: Record<string, unknown>,
): Promise<PublicFile> {
  const reference = buildFileReference(input)
  const file = await prisma.file.create({
    data: {
      userId,
      folderId,
      name: reference.name,
      mimeType: reference.mimeType,
      size: BigInt(reference.size),
      telegramChatId: reference.telegramChatId,
      telegramMessageId: reference.telegramMessageId,
      telegramFileId: reference.telegramFileId,
      telegramRemoteId: reference.telegramRemoteId,
      status: 'UPLOADED',
      thumbnailStatus: reference.mimeType.startsWith('image/') ? 'PENDING' : 'MISSING',
      uploadJobs: {
        create: { userId, state: 'UPLOADED', progress: 100 },
      },
    },
  })
  return toPublicFile(file)
}

export async function updateFileThumbnail(
  prisma: PrismaClient,
  userId: string,
  fileId: string,
  input: {
    thumbnailStatus: 'PENDING' | 'READY' | 'FAILED' | 'MISSING'
    thumbnailFileId?: string | null
    thumbnailMimeType?: string | null
    thumbnailError?: string | null
  },
): Promise<void> {
  await prisma.file.updateMany({
    where: { id: fileId, userId, status: { not: 'DELETED' } },
    data: {
      thumbnailStatus: input.thumbnailStatus,
      thumbnailFileId: input.thumbnailFileId ?? null,
      thumbnailMimeType: input.thumbnailMimeType ?? null,
      thumbnailError: input.thumbnailError ?? null,
      thumbnailUpdatedAt: new Date(),
    },
  })
}

export async function markFileDeleted(
  prisma: PrismaClient,
  userId: string,
  fileId: string,
): Promise<PublicFile | null> {
  const existing = await prisma.file.findFirst({
    where: { id: fileId, userId, status: { not: 'DELETED' } },
  })
  if (!existing) return null
  const file = await prisma.file.update({
    where: { id: existing.id },
    data: { status: 'DELETED' },
  })
  return toPublicFile(file)
}

function toPublicFile(file: {
  id: string
  name: string
  mimeType: string
  size: bigint
  status: string
  thumbnailStatus: string
  folderId: string | null
  createdAt: Date
}): PublicFile {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: Number(file.size),
    status: file.status,
    thumbnailStatus: file.thumbnailStatus,
    folderId: file.folderId,
    createdAt: file.createdAt.toISOString(),
  }
}

export interface StoredDevice {
  id: string
  sessionId: string
  name: string
  platform: string
  createdAt: Date
  lastSeenAt: Date | null
  revokedAt: Date | null
}

export async function createDevice(
  prisma: PrismaClient,
  input: { tokenHash: string; sessionId: string; name: string; platform: string },
): Promise<StoredDevice> {
  return toStoredDevice(await prisma.device.create({ data: input }))
}

export async function findDeviceByTokenHash(prisma: PrismaClient, tokenHash: string): Promise<StoredDevice | null> {
  const device = await prisma.device.findUnique({ where: { tokenHash } })
  return device ? toStoredDevice(device) : null
}

export async function touchDevice(prisma: PrismaClient, id: string, seenAt: Date): Promise<void> {
  await prisma.device.update({ where: { id }, data: { lastSeenAt: seenAt } })
}

export async function revokeDevice(prisma: PrismaClient, id: string, revokedAt: Date): Promise<void> {
  await prisma.device.updateMany({ where: { id, revokedAt: null }, data: { revokedAt } })
}

function toStoredDevice(device: StoredDevice & { tokenHash: string }): StoredDevice {
  return {
    id: device.id,
    sessionId: device.sessionId,
    name: device.name,
    platform: device.platform,
    createdAt: device.createdAt,
    lastSeenAt: device.lastSeenAt,
    revokedAt: device.revokedAt,
  }
}

export interface StoredFolder {
  id: string
  name: string
  fileCount: number
  createdAt: Date
  updatedAt: Date
}

/** Thrown when a folder name is already taken under the same parent (unique index race). */
export class FolderExistsError extends Error {
  readonly code = 'FOLDER_EXISTS'
}

const activeFiles = { status: { not: 'DELETED' as const } }

function toStoredFolder(folder: {
  id: string
  name: string
  createdAt: Date
  updatedAt: Date
  _count: { files: number }
}): StoredFolder {
  return {
    id: folder.id,
    name: folder.name,
    fileCount: folder._count.files,
    createdAt: folder.createdAt,
    updatedAt: folder.updatedAt,
  }
}

const folderSelect = {
  id: true,
  name: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { files: { where: activeFiles } } },
} as const

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002'
}

export async function listUserFolders(prisma: PrismaClient, userId: string, rootId: string): Promise<StoredFolder[]> {
  const folders = await prisma.folder.findMany({
    where: { userId, parentId: rootId },
    orderBy: { name: 'asc' },
    select: folderSelect,
  })
  return folders.map(toStoredFolder)
}

export async function findUserFolderByName(
  prisma: PrismaClient,
  userId: string,
  rootId: string,
  name: string,
): Promise<{ id: string } | null> {
  return prisma.folder.findFirst({
    where: { userId, parentId: rootId, name: { equals: name, mode: 'insensitive' } },
    select: { id: true },
  })
}

export async function createUserFolder(
  prisma: PrismaClient,
  userId: string,
  rootId: string,
  name: string,
): Promise<StoredFolder> {
  try {
    return toStoredFolder(await prisma.folder.create({ data: { userId, parentId: rootId, name }, select: folderSelect }))
  } catch (error) {
    if (isUniqueViolation(error)) throw new FolderExistsError('A folder with that name already exists.')
    throw error
  }
}

export async function renameUserFolder(
  prisma: PrismaClient,
  userId: string,
  rootId: string,
  id: string,
  name: string,
): Promise<StoredFolder | null> {
  try {
    const { count } = await prisma.folder.updateMany({ where: { id, userId, parentId: rootId }, data: { name } })
    if (count === 0) return null
  } catch (error) {
    if (isUniqueViolation(error)) throw new FolderExistsError('A folder with that name already exists.')
    throw error
  }
  const folder = await prisma.folder.findFirst({ where: { id, userId }, select: folderSelect })
  return folder ? toStoredFolder(folder) : null
}

/** Moves every file in the folder back to the root, then deletes the folder. Telegram is untouched. */
export async function deleteUserFolder(
  prisma: PrismaClient,
  userId: string,
  rootId: string,
  id: string,
): Promise<{ movedFiles: number } | null> {
  return prisma.$transaction(async (tx) => {
    const folder = await tx.folder.findFirst({ where: { id, userId, parentId: rootId }, select: { id: true } })
    if (!folder) return null
    const moved = await tx.file.updateMany({ where: { userId, folderId: id }, data: { folderId: rootId } })
    await tx.folder.delete({ where: { id } })
    return { movedFiles: moved.count }
  })
}

/** True for the user's root folder or one of their folders directly under it. */
export async function userOwnsFolder(prisma: PrismaClient, userId: string, rootId: string, folderId: string): Promise<boolean> {
  if (folderId === rootId) {
    return (await prisma.folder.count({ where: { id: rootId, userId } })) === 1
  }
  return (await prisma.folder.count({ where: { id: folderId, userId, parentId: rootId } })) === 1
}

export async function moveUserFiles(
  prisma: PrismaClient,
  userId: string,
  fileIds: string[],
  folderId: string,
): Promise<number> {
  const { count } = await prisma.file.updateMany({
    where: { id: { in: fileIds }, userId, ...activeFiles },
    data: { folderId },
  })
  return count
}

export async function listFolderFiles(prisma: PrismaClient, userId: string, folderId: string): Promise<PublicFile[]> {
  const files = await prisma.file.findMany({
    where: { userId, folderId, ...activeFiles },
    orderBy: { createdAt: 'desc' },
  })
  return files.map(toPublicFile)
}

export interface StoredProfile {
  firstName: string
  lastName: string | null
  displayName: string | null
  avatarEmoji: string | null
  hasAvatarImage: boolean
  updatedAt: Date | null
}

export interface StoredAvatarImage {
  bytes: Uint8Array
  mimeType: string
  updatedAt: Date
}

/** The user's Telegram name plus whatever they picked in Pocket. Never loads the avatar bytes. */
export async function getUserProfile(prisma: PrismaClient, userId: string): Promise<StoredProfile | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true,
      lastName: true,
      profile: { select: { displayName: true, avatarEmoji: true, avatarMimeType: true, updatedAt: true } },
    },
  })
  if (!user) return null
  return {
    firstName: user.firstName,
    lastName: user.lastName,
    displayName: user.profile?.displayName ?? null,
    avatarEmoji: user.profile?.avatarEmoji ?? null,
    hasAvatarImage: Boolean(user.profile?.avatarMimeType),
    updatedAt: user.profile?.updatedAt ?? null,
  }
}

export interface ProfileChanges {
  /** undefined leaves it; null resets to the Telegram name. */
  displayName?: string | null
  /** undefined leaves it; a value replaces any photo; null clears the emoji. */
  avatarEmoji?: string | null
}

export async function updateUserProfile(prisma: PrismaClient, userId: string, changes: ProfileChanges): Promise<void> {
  const data: { displayName?: string | null; avatarEmoji?: string | null; avatarImage?: null; avatarMimeType?: null } = {}
  if (changes.displayName !== undefined) data.displayName = changes.displayName
  if (changes.avatarEmoji !== undefined) data.avatarEmoji = changes.avatarEmoji
  if (changes.avatarEmoji) {
    data.avatarImage = null
    data.avatarMimeType = null
  }
  await prisma.userProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}

/** Stores a processed avatar photo and drops any emoji. */
export async function setUserAvatarImage(prisma: PrismaClient, userId: string, bytes: Uint8Array, mimeType: string): Promise<void> {
  const data = { avatarImage: Buffer.from(bytes), avatarMimeType: mimeType, avatarEmoji: null }
  await prisma.userProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}

/** Back to the default initials avatar. */
export async function clearUserAvatar(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.userProfile.updateMany({
    where: { userId },
    data: { avatarImage: null, avatarMimeType: null, avatarEmoji: null },
  })
}

export async function getUserAvatarImage(prisma: PrismaClient, userId: string): Promise<StoredAvatarImage | null> {
  const profile = await prisma.userProfile.findUnique({
    where: { userId },
    select: { avatarImage: true, avatarMimeType: true, updatedAt: true },
  })
  if (!profile?.avatarImage || !profile.avatarMimeType) return null
  return { bytes: profile.avatarImage, mimeType: profile.avatarMimeType, updatedAt: profile.updatedAt }
}
