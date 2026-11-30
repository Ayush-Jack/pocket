import { useEffect, useState } from 'react'
import { createVideoPlayer, type VideoThumbnail } from 'expo-video'
import { Platform } from 'react-native'
import type { PocketClient } from './api'
import { createThumbnailQueue } from './thumbnail-queue'

/** Width used for grid tiles; the frame is decoded on the device, not the server. */
const THUMB_MAX_WIDTH = 480

/**
 * Telegram keeps uploaded videos as plain documents, usually without a thumbnail, and the API only
 * makes thumbnails for images. So the app grabs a frame itself: expo-video reads the start of
 * `/api/files/:id/preview` with ranged requests (same Bearer device token) and decodes one frame.
 */
let queue: ReturnType<typeof createThumbnailQueue<VideoThumbnail>> | null = null

function queueFor(client: PocketClient) {
  queue ??= createThumbnailQueue(async (id) => {
    const player = createVideoPlayer({ uri: client.fileUrl(id, 'preview'), headers: client.authHeaders() })
    try {
      const [thumb] = await player.generateThumbnailsAsync(1, { maxWidth: THUMB_MAX_WIDTH })
      return thumb ?? null
    } finally {
      player.release()
    }
  })
  return queue
}

/** Thumbnail for one video file, or null while loading / when no frame could be read. */
export function useVideoThumbnail(client: PocketClient, id: string, enabled: boolean): VideoThumbnail | null {
  const supported = enabled && Platform.OS !== 'web'
  const [thumb, setThumb] = useState<VideoThumbnail | null>(() => (supported ? (queueFor(client).peek(id) ?? null) : null))

  useEffect(() => {
    if (!supported) return
    let cancelled = false
    void queueFor(client)
      .get(id)
      .then((value) => {
        if (!cancelled) setThumb(value)
      })
    return () => {
      cancelled = true
    }
  }, [client, id, supported])

  return thumb
}
