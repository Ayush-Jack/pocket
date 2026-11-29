import { createHash, randomBytes } from 'node:crypto'
import type { IncomingHttpHeaders } from 'node:http'

/**
 * Per-device tokens for the mobile app.
 * The app sends `Authorization: Bearer pkt_...` to the gateway. The gateway swaps it for
 * SESSION_SECRET plus the device's worker session id, so the worker and the secret never change
 * and the secret never ships in the app.
 */

export const DEVICE_TOKEN_PREFIX = 'pkt_'
const DEVICE_TOKEN = /^pkt_[A-Za-z0-9_-]{43}$/
const PLATFORMS = new Set(['ios', 'android'])
const MAX_NAME_LENGTH = 64
/** Write lastSeenAt at most this often so file browsing is not one DB write per request. */
export const LAST_SEEN_INTERVAL_MS = 5 * 60 * 1000

export interface DeviceRecord {
  id: string
  sessionId: string
  name: string
  platform: string
  createdAt: Date
  lastSeenAt: Date | null
  revokedAt: Date | null
}

export interface DeviceStore {
  create(input: { tokenHash: string; sessionId: string; name: string; platform: string }): Promise<DeviceRecord>
  findByTokenHash(tokenHash: string): Promise<DeviceRecord | null>
  touch(id: string, seenAt: Date): Promise<void>
  revoke(id: string, revokedAt: Date): Promise<void>
}

export interface DeviceInput {
  name: string
  platform: string
}

export interface PublicDevice {
  id: string
  name: string
  platform: string
  createdAt: string
  lastSeenAt: string | null
}

export function isDeviceToken(token: string): boolean {
  return DEVICE_TOKEN.test(token)
}

export function hashDeviceToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

/** Returns null when the body is not a valid `{ name, platform }`. */
export function readDeviceInput(body: unknown): DeviceInput | null {
  if (!body || typeof body !== 'object') return null
  const { name, platform } = body as Record<string, unknown>
  if (typeof name !== 'string' || typeof platform !== 'string') return null
  const cleanName = name.trim()
  if (cleanName.length === 0 || cleanName.length > MAX_NAME_LENGTH) return null
  if (!PLATFORMS.has(platform)) return null
  return { name: cleanName, platform }
}

export async function issueDeviceToken(
  store: DeviceStore,
  input: DeviceInput,
): Promise<{ token: string; device: DeviceRecord }> {
  const token = `${DEVICE_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  // Same shape as the web cookie id, so the worker gives this device its own TDLib database.
  const sessionId = randomBytes(16).toString('hex')
  const device = await store.create({ tokenHash: hashDeviceToken(token), sessionId, ...input })
  return { token, device }
}

/** Returns the device for a live token, or null for unknown, malformed, or revoked tokens. */
export async function verifyDeviceToken(
  store: DeviceStore,
  token: string,
  now: Date = new Date(),
): Promise<DeviceRecord | null> {
  if (!isDeviceToken(token)) return null
  const device = await store.findByTokenHash(hashDeviceToken(token))
  if (!device || device.revokedAt) return null
  if (!device.lastSeenAt || now.getTime() - device.lastSeenAt.getTime() >= LAST_SEEN_INTERVAL_MS) {
    await store.touch(device.id, now)
    device.lastSeenAt = now
  }
  return device
}

export async function revokeDeviceToken(store: DeviceStore, device: DeviceRecord, now: Date = new Date()): Promise<void> {
  await store.revoke(device.id, now)
}

export function publicDevice(device: DeviceRecord): PublicDevice {
  return {
    id: device.id,
    name: device.name,
    platform: device.platform,
    createdAt: device.createdAt.toISOString(),
    lastSeenAt: device.lastSeenAt?.toISOString() ?? null,
  }
}

export type DeviceAuth =
  | { kind: 'none' }
  | { kind: 'rejected' }
  | { kind: 'device'; device: DeviceRecord }

/**
 * Gateway middleware. A request without a device token is left untouched, so the
 * SESSION_SECRET path keeps working as before. A valid device token is replaced in place with
 * the secret and the device's own session id; any client-sent session or upload ticket is dropped.
 */
export async function applyDeviceAuth(
  headers: IncomingHttpHeaders,
  store: DeviceStore,
  secret: string,
  now: Date = new Date(),
): Promise<DeviceAuth> {
  const header = headers.authorization
  if (!header?.startsWith(`Bearer ${DEVICE_TOKEN_PREFIX}`) || header === `Bearer ${secret}`) return { kind: 'none' }
  const device = await verifyDeviceToken(store, header.slice('Bearer '.length).trim(), now)
  if (!device) return { kind: 'rejected' }
  headers.authorization = `Bearer ${secret}`
  headers['x-pocket-session'] = device.sessionId
  delete headers['x-upload-ticket']
  return { kind: 'device', device }
}
