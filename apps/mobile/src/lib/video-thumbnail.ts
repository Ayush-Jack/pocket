import { useEffect, useState } from 'react'
import { createVideoPlayer, type VideoPlayer, type VideoThumbnail } from 'expo-video'
import { Platform } from 'react-native'
import type { PocketClient } from './api'
import { createThumbnailQueue } from './thumbnail-queue'

/** Width used for grid tiles; the frame is decoded on the device, not the server. */
const THUMB_MAX_WIDTH = 480
/** How long to wait for the player to learn the duration before showing the tile without it. */
const DURATION_WAIT_MS = 8000

export interface VideoPreview {
  thumbnail: VideoThumbnail | null
  /** Seconds, or null when it could not be read in time. */
  duration: number | null
}

/**
 * Telegram keeps uploaded videos as plain documents, usually without a thumbnail, and the API only
 * makes thumbnails for images. So the app grabs a frame itself: expo-video reads the start of
 * `/api/files/:id/preview` with ranged requests (same Bearer device token) and decodes one frame.
 */
let queue: ReturnType<typeof createThumbnailQueue<VideoPreview>> | null = null

function waitForDuration(player: VideoPlayer): Promise<number | null> {
  if (player.status === 'readyToPlay') return Promise.resolve(player.duration || null)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      sub.remove()
      resolve(null)
    }, DURATION_WAIT_MS)
    const sub = player.addListener('statusChange', ({ status }) => {
      if (status !== 'readyToPlay' && status !== 'error') return
      clearTimeout(timer)
      sub.remove()
      resolve(status === 'readyToPlay' ? player.duration || null : null)
    })
  })
}

function queueFor(client: PocketClient) {
  queue ??= createThumbnailQueue(async (id) => {
    const player = createVideoPlayer({ uri: client.fileUrl(id, 'preview'), headers: client.authHeaders() })
    try {
      const [thumbs, duration] = await Promise.all([
        player.generateThumbnailsAsync(1, { maxWidth: THUMB_MAX_WIDTH }).catch(() => []),
        waitForDuration(player),
      ])
      return { thumbnail: thumbs[0] ?? null, duration }
    } finally {
      player.release()
    }
  })
  return queue
}

/** Frame and duration for one video file, or null while loading / on web. */
export function useVideoThumbnail(client: PocketClient, id: string, enabled: boolean): VideoPreview | null {
  const supported = enabled && Platform.OS !== 'web'
  const [preview, setPreview] = useState<VideoPreview | null>(() => (supported ? (queueFor(client).peek(id) ?? null) : null))

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    void queueFor(client)
      .get(id)
      .then((value) => {
        if (!cancelled) setPreview(value)
      })
    return () => {
      cancelled = true
    }
  }, [client, id, supported])

  return preview
}
