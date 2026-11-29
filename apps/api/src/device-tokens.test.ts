import assert from 'node:assert/strict'
import type { IncomingHttpHeaders } from 'node:http'
import { describe, it } from 'vitest'
import {
  LAST_SEEN_INTERVAL_MS,
  applyDeviceAuth,
  hashDeviceToken,
  isDeviceToken,
  issueDeviceToken,
  publicDevice,
  readDeviceInput,
  revokeDeviceToken,
  verifyDeviceToken,
  type DeviceRecord,
  type DeviceStore,
} from './device-tokens'

const SECRET = 'server-secret-0123456789'

class MemoryStore implements DeviceStore {
  readonly rows = new Map<string, DeviceRecord & { tokenHash: string }>()
  touches = 0

  async create(input: { tokenHash: string; sessionId: string; name: string; platform: string }): Promise<DeviceRecord> {
    const row = { id: `dev${this.rows.size + 1}`, createdAt: new Date(0), lastSeenAt: null, revokedAt: null, ...input }
    this.rows.set(row.id, row)
    return { ...row }
  }

  async findByTokenHash(tokenHash: string): Promise<DeviceRecord | null> {
    const row = [...this.rows.values()].find((candidate) => candidate.tokenHash === tokenHash)
    return row ? { ...row } : null
  }

  async touch(id: string, seenAt: Date): Promise<void> {
    this.touches += 1
    const row = this.rows.get(id)
    if (row) row.lastSeenAt = seenAt
  }

  async revoke(id: string, revokedAt: Date): Promise<void> {
    const row = this.rows.get(id)
    if (row && !row.revokedAt) row.revokedAt = revokedAt
  }
}

const phone = { name: 'Pixel 8', platform: 'android' }

describe('issueDeviceToken', () => {
  it('returns a prefixed token and stores only its hash with a fresh worker session id', async () => {
    const store = new MemoryStore()
    const { token, device } = await issueDeviceToken(store, phone)
    assert.ok(isDeviceToken(token))
    const row = store.rows.get(device.id)
    assert.ok(row)
    assert.equal(row.tokenHash, hashDeviceToken(token))
    assert.ok(!JSON.stringify(row).includes(token))
    assert.match(row.sessionId, /^[a-f0-9]{32}$/)
    assert.equal(row.name, 'Pixel 8')
    assert.equal(row.platform, 'android')
  })

  it('gives every device a different token and session', async () => {
    const store = new MemoryStore()
    const first = await issueDeviceToken(store, phone)
    const second = await issueDeviceToken(store, phone)
    assert.notEqual(first.token, second.token)
    assert.notEqual(first.device.sessionId, second.device.sessionId)
  })
})

describe('readDeviceInput', () => {
  it('accepts ios and android with a trimmed name', () => {
    assert.deepEqual(readDeviceInput({ name: '  iPhone  ', platform: 'ios' }), { name: 'iPhone', platform: 'ios' })
  })

  it('rejects missing, empty, long, or unknown values', () => {
    assert.equal(readDeviceInput(null), null)
    assert.equal(readDeviceInput({ name: '', platform: 'ios' }), null)
    assert.equal(readDeviceInput({ name: 'x'.repeat(65), platform: 'ios' }), null)
    assert.equal(readDeviceInput({ name: 'PC', platform: 'windows' }), null)
    assert.equal(readDeviceInput({ name: 5, platform: 'ios' }), null)
  })
})

describe('verifyDeviceToken', () => {
  it('accepts a live token and rejects unknown or malformed ones', async () => {
    const store = new MemoryStore()
    const { token, device } = await issueDeviceToken(store, phone)
    assert.equal((await verifyDeviceToken(store, token))?.id, device.id)
    assert.equal(await verifyDeviceToken(store, `${token.slice(0, -1)}A`), null)
    assert.equal(await verifyDeviceToken(store, 'pkt_short'), null)
    assert.equal(await verifyDeviceToken(store, SECRET), null)
  })

  it('rejects a revoked token', async () => {
    const store = new MemoryStore()
    const { token, device } = await issueDeviceToken(store, phone)
    await revokeDeviceToken(store, device)
    assert.equal(await verifyDeviceToken(store, token), null)
  })

  it('updates lastSeenAt at most once per interval', async () => {
    const store = new MemoryStore()
    const { token } = await issueDeviceToken(store, phone)
    const start = new Date(1_000_000)
    await verifyDeviceToken(store, token, start)
    await verifyDeviceToken(store, token, new Date(start.getTime() + 1000))
    assert.equal(store.touches, 1)
    const later = await verifyDeviceToken(store, token, new Date(start.getTime() + LAST_SEEN_INTERVAL_MS))
    assert.equal(store.touches, 2)
    assert.equal(later && publicDevice(later).lastSeenAt, new Date(start.getTime() + LAST_SEEN_INTERVAL_MS).toISOString())
  })
})

describe('applyDeviceAuth', () => {
  it('leaves SESSION_SECRET requests untouched', async () => {
    const store = new MemoryStore()
    const headers: IncomingHttpHeaders = { authorization: `Bearer ${SECRET}`, 'x-pocket-session': 'a'.repeat(32) }
    const result = await applyDeviceAuth(headers, store, SECRET)
    assert.deepEqual(result, { kind: 'none' })
    assert.deepEqual(headers, { authorization: `Bearer ${SECRET}`, 'x-pocket-session': 'a'.repeat(32) })
  })

  it('leaves requests without authorization untouched', async () => {
    const headers: IncomingHttpHeaders = { 'x-upload-ticket': 'ticket' }
    assert.deepEqual(await applyDeviceAuth(headers, new MemoryStore(), SECRET), { kind: 'none' })
    assert.deepEqual(headers, { 'x-upload-ticket': 'ticket' })
  })

  it('swaps a device token for the secret and its own session, ignoring client-sent session and ticket', async () => {
    const store = new MemoryStore()
    const { token, device } = await issueDeviceToken(store, phone)
    const headers: IncomingHttpHeaders = {
      authorization: `Bearer ${token}`,
      'x-pocket-session': 'b'.repeat(32),
      'x-upload-ticket': 'someone-elses-ticket',
    }
    const result = await applyDeviceAuth(headers, store, SECRET)
    assert.equal(result.kind, 'device')
    assert.equal(headers.authorization, `Bearer ${SECRET}`)
    assert.equal(headers['x-pocket-session'], device.sessionId)
    assert.equal(headers['x-upload-ticket'], undefined)
  })

  it('rejects revoked or unknown device tokens without adding the secret', async () => {
    const store = new MemoryStore()
    const { token, device } = await issueDeviceToken(store, phone)
    await revokeDeviceToken(store, device)
    const headers: IncomingHttpHeaders = { authorization: `Bearer ${token}` }
    assert.deepEqual(await applyDeviceAuth(headers, store, SECRET), { kind: 'rejected' })
    assert.equal(headers.authorization, `Bearer ${token}`)
    assert.equal(headers['x-pocket-session'], undefined)
  })
})
