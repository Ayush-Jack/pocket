/**
 * The user's Pocket profile: a display name and an avatar (emoji, photo, or default initials).
 * Profile data is DB-only, so the gateway answers these routes itself and the auth worker does
 * not change. Photos are shrunk to a small square JPEG and stored in Postgres (see avatar-image.ts).
 */

export const MAX_DISPLAY_NAME_LENGTH = 40
/** Largest photo the API accepts before shrinking it. */
export const MAX_AVATAR_UPLOAD_BYTES = 5 * 1024 * 1024
export const AVATAR_UPLOAD_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'] as const

export interface ProfileRecord {
  firstName: string
  lastName: string | null
  displayName: string | null
  avatarEmoji: string | null
  hasAvatarImage: boolean
  updatedAt: Date | null
}

export interface AvatarImage {
  bytes: Uint8Array
  mimeType: string
  updatedAt: Date
}

export interface ProfileStore {
  get(userId: string): Promise<ProfileRecord | null>
  update(userId: string, changes: { displayName?: string | null; avatarEmoji?: string | null }): Promise<void>
  setImage(userId: string, bytes: Uint8Array, mimeType: string): Promise<void>
  clearAvatar(userId: string): Promise<void>
  getImage(userId: string): Promise<AvatarImage | null>
}

/** Turns an uploaded photo into the stored avatar. Throws InvalidAvatarError for non-images. */
export type AvatarProcessor = (input: Uint8Array) => Promise<{ bytes: Uint8Array; mimeType: string }>

export class InvalidAvatarError extends Error {}

export interface ProfileReply {
  status: number
  body: Record<string, unknown>
}

const notAllowed: ProfileReply = { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Not allowed.' } }
const notFound: ProfileReply = { status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'Not found.' } }
const invalidName: ProfileReply = {
  status: 400,
  body: { ok: false, code: 'INVALID_DISPLAY_NAME', message: `Use a name of 1–${MAX_DISPLAY_NAME_LENGTH} characters.` },
}
const invalidEmoji: ProfileReply = { status: 400, body: { ok: false, code: 'INVALID_EMOJI', message: 'Pick a single emoji.' } }
const invalidImage: ProfileReply = {
  status: 400,
  body: { ok: false, code: 'INVALID_IMAGE', message: 'Upload a JPEG, PNG, WebP or GIF photo.' },
}

export function isProfileRoute(pathName: string): boolean {
  return pathName === '/api/profile' || pathName === '/api/profile/avatar'
}

/** Trimmed name with single spaces; null for empty, too long, or control characters. */
export function readDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name.length === 0 || [...name].length > MAX_DISPLAY_NAME_LENGTH) return null
  if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/.test(name)) return null
  return name
}

const emojiPart = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3#*0-9]|[\u{e0020}-\u{e007f}])+$/u

/** One emoji (a single grapheme, ZWJ sequences and flags included), or null. */
export function readEmoji(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const emoji = raw.trim()
  if (emoji.length === 0 || emoji.length > 32 || !emojiPart.test(emoji)) return null
  if (!/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(emoji)) return null
  // A flag is a pair of regional indicators; a lone one is not an emoji.
  const flagLetters = emoji.match(/\p{Regional_Indicator}/gu)?.length ?? 0
  if (flagLetters !== 0 && flagLetters !== 2) return null
  const graphemes = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emoji)]
  return graphemes.length === 1 ? emoji : null
}

export function telegramName(record: Pick<ProfileRecord, 'firstName' | 'lastName'>): string {
  return [record.firstName, record.lastName].filter(Boolean).join(' ').trim() || 'Pocket user'
}

export function initialsFor(name: string): string {
  const words = name.split(' ').filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[words.length - 1]] : words
  return letters.map((word) => [...word][0] ?? '').join('').toUpperCase() || 'P'
}

export function publicProfile(record: ProfileRecord) {
  const fallback = telegramName(record)
  const name = record.displayName ?? fallback
  return {
    name,
    displayName: record.displayName,
    telegramName: fallback,
    initials: initialsFor(name),
    avatar: record.hasAvatarImage ? 'image' : record.avatarEmoji ? 'emoji' : 'initials',
    avatarEmoji: record.avatarEmoji,
    /** Changes whenever the profile changes, so clients can bust a cached avatar photo. */
    avatarVersion: record.updatedAt ? String(record.updatedAt.getTime()) : '0',
  }
}

async function profileReply(store: ProfileStore, userId: string): Promise<ProfileReply> {
  const record = await store.get(userId)
  return record ? { status: 200, body: { ok: true, profile: publicProfile(record) } } : notFound
}

/** GET and PATCH /api/profile, DELETE /api/profile/avatar. */
export async function handleProfileRequest(
  method: string,
  pathName: string,
  body: unknown,
  userId: string,
  store: ProfileStore,
): Promise<ProfileReply> {
  if (pathName === '/api/profile') {
    if (method === 'GET') return profileReply(store, userId)
    if (method !== 'PATCH') return notAllowed
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : null
    if (!record) return { status: 400, body: { ok: false, code: 'INVALID_REQUEST', message: 'Send a JSON body.' } }
    const changes: { displayName?: string | null; avatarEmoji?: string | null } = {}
    if ('displayName' in record) {
      const raw = record.displayName
      if (raw === null || (typeof raw === 'string' && raw.trim() === '')) changes.displayName = null
      else {
        const name = readDisplayName(raw)
        if (!name) return invalidName
        changes.displayName = name
      }
    }
    if ('avatarEmoji' in record) {
      if (record.avatarEmoji === null) changes.avatarEmoji = null
      else {
        const emoji = readEmoji(record.avatarEmoji)
        if (!emoji) return invalidEmoji
        changes.avatarEmoji = emoji
      }
    }
    if (Object.keys(changes).length === 0) {
      return { status: 400, body: { ok: false, code: 'INVALID_REQUEST', message: 'Send displayName or avatarEmoji.' } }
    }
    await store.update(userId, changes)
    return profileReply(store, userId)
  }
  if (pathName === '/api/profile/avatar' && method === 'DELETE') {
    await store.clearAvatar(userId)
    return profileReply(store, userId)
  }
  return notAllowed
}

/** PUT /api/profile/avatar with the raw photo as the body. */
export async function handleAvatarUpload(
  contentType: string | undefined,
  input: Uint8Array,
  userId: string,
  store: ProfileStore,
  processAvatar: AvatarProcessor,
): Promise<ProfileReply> {
  const type = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
  if (!(AVATAR_UPLOAD_TYPES as readonly string[]).includes(type) || input.length === 0) return invalidImage
  let avatar: { bytes: Uint8Array; mimeType: string }
  try {
    avatar = await processAvatar(input)
  } catch (error) {
    if (error instanceof InvalidAvatarError) return invalidImage
    throw error
  }
  await store.setImage(userId, avatar.bytes, avatar.mimeType)
  return profileReply(store, userId)
}
