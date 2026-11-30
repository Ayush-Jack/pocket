import sharp, { type Sharp } from 'sharp'
import { InvalidAvatarError } from './profile'

export const AVATAR_SIZE = 256
export const MAX_AVATAR_BYTES = 100 * 1024
/** Rejects decompression bombs before sharp allocates the full image. */
const MAX_INPUT_PIXELS = 40_000_000

/**
 * Center-crops the photo to a square, shrinks it to 256x256, drops metadata (EXIF, GPS), and
 * re-encodes it as JPEG under 100 KB so it can live in Postgres without any paid storage.
 */
export async function processAvatar(input: Uint8Array): Promise<{ bytes: Uint8Array; mimeType: string }> {
  let pipeline: Sharp
  try {
    pipeline = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, animated: false })
    const meta = await pipeline.metadata()
    if (!meta.width || !meta.height || !['jpeg', 'png', 'webp', 'gif'].includes(meta.format ?? '')) {
      throw new InvalidAvatarError('Unsupported image.')
    }
  } catch (error) {
    if (error instanceof InvalidAvatarError) throw error
    throw new InvalidAvatarError('Unreadable image.')
  }
  const square = pipeline
    .rotate()
    .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover', position: 'attention' })
    .flatten({ background: '#f6f8fc' })
  for (const quality of [82, 70, 55, 40]) {
    const bytes = await square.clone().jpeg({ quality, mozjpeg: true }).toBuffer()
    if (bytes.length <= MAX_AVATAR_BYTES) return { bytes, mimeType: 'image/jpeg' }
  }
  throw new InvalidAvatarError('Image is too detailed.')
}
