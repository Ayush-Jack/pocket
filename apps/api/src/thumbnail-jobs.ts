import type { PrismaClient } from '@prisma/client'
import type { TelegramStorageService } from '@telegram-drive/types'
import { getFileForUser, updateFileThumbnail } from '@telegram-drive/metadata'
import { ThumbnailCache } from './thumbnail-cache'

const MIME_JPEG = 'image/jpeg'

export async function processThumbnailJob(
  prisma: PrismaClient,
  cache: ThumbnailCache,
  service: TelegramStorageService,
  userId: string,
  fileId: string,
): Promise<void> {
  try {
    const file = await getFileForUser(prisma, userId, fileId)
    if (!file || !file.mimeType.startsWith('image/')) {
      await cache.setMeta(fileId, { status: 'MISSING', updatedAt: new Date().toISOString() })
      return
    }
    const local = await service.downloadSavedThumbnail(file.telegramMessageId, file.telegramRemoteId)
    if (!local) {
      await updateFileThumbnail(prisma, userId, fileId, {
        thumbnailStatus: 'MISSING',
        thumbnailFileId: null,
        thumbnailMimeType: null,
        thumbnailError: null,
      })
      await cache.setMeta(fileId, { status: 'MISSING', updatedAt: new Date().toISOString() })
      return
    }
    await updateFileThumbnail(prisma, userId, fileId, {
      thumbnailStatus: 'READY',
      thumbnailFileId: local.fileId,
      thumbnailMimeType: local.mimeType ?? MIME_JPEG,
      thumbnailError: null,
    })
    await cache.setMeta(fileId, {
      status: 'READY',
      fileId: local.fileId,
      mimeType: local.mimeType ?? MIME_JPEG,
      updatedAt: new Date().toISOString(),
    })
    process.stdout.write(`${JSON.stringify({ ok: true, operation: 'thumbnail.ready', fileId })}\n`)
  } catch (error) {
    await updateFileThumbnail(prisma, userId, fileId, {
      thumbnailStatus: 'FAILED',
      thumbnailFileId: null,
      thumbnailMimeType: null,
      thumbnailError: error instanceof Error ? error.message.slice(0, 120) : 'THUMBNAIL_FAILED',
    }).catch(() => undefined)
    await cache.setMeta(fileId, { status: 'FAILED', updatedAt: new Date().toISOString() }).catch(() => undefined)
    process.stdout.write(`${JSON.stringify({ ok: false, operation: 'thumbnail.failed', fileId })}\n`)
  } finally {
    await cache.releaseLock(fileId).catch(() => undefined)
  }
}

export async function drainThumbnailQueue(
  prisma: PrismaClient,
  cache: ThumbnailCache,
  service: TelegramStorageService,
  userId: string,
  limit = 2,
): Promise<void> {
  for (let index = 0; index < limit; index += 1) {
    const next = await cache.dequeue().catch(() => null)
    if (!next) break
    await processThumbnailJob(prisma, cache, service, userId, next)
  }
}
