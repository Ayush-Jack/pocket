/** Same rules and emoji picks as the web profile page and the gateway (`apps/api/src/profile.ts`). */
export const MAX_DISPLAY_NAME = 40
export const MAX_PHOTO_BYTES = 5 * 1024 * 1024
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']

export const AVATAR_EMOJIS = [
  '😀', '😎', '🥳', '🤓', '😇', '🤠', '🥰', '😺',
  '🦊', '🐼', '🐨', '🐯', '🦁', '🐸', '🐧', '🦄',
  '🐙', '🦋', '🌸', '🌻', '🌈', '⭐', '🔥', '⚡',
  '🍕', '🍩', '☕', '🎧', '🎮', '📷', '🚀', '💎',
]

/** Trimmed name with single spaces, or null when empty (empty means "use my Telegram name"). */
export function cleanDisplayName(raw: string): string | null {
  const name = raw.trim().replace(/\s+/g, ' ')
  return name.length > 0 ? name : null
}

/** Picked photo check before uploading: a supported image under 5 MB. Returns an error message or null. */
export function photoProblem(mimeType: string | null | undefined, size: number | null | undefined): string | null {
  if (!mimeType || !PHOTO_TYPES.includes(mimeType)) return 'Use a JPEG, PNG, WebP or GIF photo.'
  if (size != null && size > MAX_PHOTO_BYTES) return 'Use a photo under 5 MB.'
  return null
}
