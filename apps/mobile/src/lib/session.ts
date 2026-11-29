/** Same cookie name and id shape the web app uses (apps/web/src/lib/pocket-session.ts). */
export const SESSION_COOKIE = 'pocket_session'

const SESSION_ID = /^[a-f0-9]{32}$/

export function isSessionId(value: unknown): value is string {
  return typeof value === 'string' && SESSION_ID.test(value)
}

/** Turns 16 random bytes into the 32-char hex device session id. */
export function sessionIdFromBytes(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error('A session id needs 16 random bytes.')
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
