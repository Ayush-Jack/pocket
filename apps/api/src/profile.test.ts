import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import sharp from 'sharp'
import { describe, it } from 'vitest'
import { AVATAR_SIZE, MAX_AVATAR_BYTES, processAvatar } from './avatar-image'
import { DeviceSessions } from './device-sessions'
import {
  handleAvatarUpload,
  handleProfileRequest,
  initialsFor,
  InvalidAvatarError,
  isProfileRoute,
  readDisplayName,
  readEmoji,
  type ProfileRecord,
  type ProfileStore,
} from './profile'
import { handleRequest, type AppContext } from './server'

interface MemProfile extends ProfileRecord {
  image: Uint8Array | null
}

/** In-memory ProfileStore that mirrors the Prisma repository's rules. */
function memoryStore() {
  const users = new Map<string, MemProfile>([
    ['user-a', { firstName: 'Ayush', lastName: 'Srivastava', displayName: null, avatarEmoji: null, hasAvatarImage: false, updatedAt: null, image: null }],
    ['user-b', { firstName: 'Bob', lastName: null, displayName: null, avatarEmoji: null, hasAvatarImage: false, updatedAt: null, image: null }],
  ])
  let clock = 1_000
  const touch = (user: MemProfile) => {
    clock += 1
    user.updatedAt = new Date(clock)
  }
  const store: ProfileStore = {
    get: async (userId) => {
      const user = users.get(userId)
      if (!user) return null
      const { image: _image, ...record } = user
      return record
    },
    update: async (userId, changes) => {
      const user = users.get(userId)!
      if (changes.displayName !== undefined) user.displayName = changes.displayName
      if (changes.avatarEmoji !== undefined) user.avatarEmoji = changes.avatarEmoji
      if (changes.avatarEmoji) {
        user.image = null
        user.hasAvatarImage = false
      }
      touch(user)
    },
    setImage: async (userId, bytes) => {
      const user = users.get(userId)!
      user.image = bytes
      user.hasAvatarImage = true
      user.avatarEmoji = null
      touch(user)
    },
    clearAvatar: async (userId) => {
      const user = users.get(userId)!
      user.image = null
      user.hasAvatarImage = false
      user.avatarEmoji = null
      touch(user)
    },
    getImage: async (userId) => {
      const user = users.get(userId)
      return user?.image ? { bytes: user.image, mimeType: 'image/jpeg', updatedAt: user.updatedAt ?? new Date(0) } : null
    },
  }
  return { store, users }
}

describe('profile validation', () => {
  it('accepts sensible names and rejects empty, long, or control-character names', () => {
    assert.equal(readDisplayName('  Ayush   S  '), 'Ayush S')
    assert.equal(readDisplayName('आयुष'), 'आयुष')
    assert.equal(readDisplayName('x'.repeat(40)), 'x'.repeat(40))
    for (const bad of ['', '   ', 'x'.repeat(41), 'a\u0000b', 'a\u202eb', 42, null]) assert.equal(readDisplayName(bad), null)
  })

  it('accepts exactly one emoji, including ZWJ sequences, skin tones and flags', () => {
    for (const ok of ['😀', '👍🏽', '👩‍💻', '🏳️‍🌈', '🇮🇳', '❤️', '1️⃣']) assert.equal(readEmoji(ok), ok)
    for (const bad of ['', 'a', '😀😀', 'hi 😀', '1', '<script>', '🇮', null, 5]) assert.equal(readEmoji(bad), null, String(bad))
  })

  it('builds initials from the effective name', () => {
    assert.equal(initialsFor('Ayush Srivastava'), 'AS')
    assert.equal(initialsFor('ayush'), 'A')
    assert.equal(initialsFor('Ayush Kumar Srivastava'), 'AS')
  })

  it('only claims the profile routes', () => {
    assert.ok(isProfileRoute('/api/profile'))
    assert.ok(isProfileRoute('/api/profile/avatar'))
    assert.ok(!isProfileRoute('/api/profiles'))
    assert.ok(!isProfileRoute('/api/me'))
  })
})

describe('profile handler', () => {
  it('defaults to the Telegram name and initials', async () => {
    const { store } = memoryStore()
    const reply = await handleProfileRequest('GET', '/api/profile', null, 'user-a', store)
    assert.equal(reply.status, 200)
    assert.deepEqual(reply.body.profile, {
      name: 'Ayush Srivastava',
      displayName: null,
      telegramName: 'Ayush Srivastava',
      initials: 'AS',
      avatar: 'initials',
      avatarEmoji: null,
      avatarVersion: '0',
    })
  })

  it('renames, sets an emoji, and resets the name with null or blank', async () => {
    const { store } = memoryStore()
    let reply = await handleProfileRequest('PATCH', '/api/profile', { displayName: ' Jack ', avatarEmoji: '🦊' }, 'user-a', store)
    assert.equal(reply.status, 200)
    const profile = reply.body.profile as Record<string, unknown>
    assert.equal(profile.name, 'Jack')
    assert.equal(profile.initials, 'J')
    assert.equal(profile.avatar, 'emoji')
    assert.equal(profile.avatarEmoji, '🦊')
    reply = await handleProfileRequest('PATCH', '/api/profile', { displayName: '' }, 'user-a', store)
    assert.equal((reply.body.profile as Record<string, unknown>).name, 'Ayush Srivastava')
    assert.equal((reply.body.profile as Record<string, unknown>).avatarEmoji, '🦊')
  })

  it('rejects bad input without saving anything', async () => {
    const { store, users } = memoryStore()
    for (const body of [null, {}, { displayName: 'x'.repeat(41) }, { avatarEmoji: 'nope' }, { displayName: 'ok', avatarEmoji: '😀😀' }]) {
      assert.equal((await handleProfileRequest('PATCH', '/api/profile', body, 'user-a', store)).status, 400)
    }
    assert.equal(users.get('user-a')!.displayName, null)
    assert.equal((await handleProfileRequest('POST', '/api/profile', {}, 'user-a', store)).status, 405)
  })

  it('a photo replaces the emoji, an emoji replaces the photo, DELETE resets to initials', async () => {
    const { store, users } = memoryStore()
    await handleProfileRequest('PATCH', '/api/profile', { avatarEmoji: '🦊' }, 'user-a', store)
    const fake = async () => ({ bytes: new Uint8Array([1, 2, 3]), mimeType: 'image/jpeg' })
    let reply = await handleAvatarUpload('image/png', new Uint8Array([9]), 'user-a', store, fake)
    assert.equal((reply.body.profile as Record<string, unknown>).avatar, 'image')
    assert.equal(users.get('user-a')!.avatarEmoji, null)
    reply = await handleProfileRequest('PATCH', '/api/profile', { avatarEmoji: '🐼' }, 'user-a', store)
    assert.equal((reply.body.profile as Record<string, unknown>).avatar, 'emoji')
    assert.equal(users.get('user-a')!.image, null)
    reply = await handleProfileRequest('DELETE', '/api/profile/avatar', null, 'user-a', store)
    assert.equal((reply.body.profile as Record<string, unknown>).avatar, 'initials')
    assert.equal(users.get('user-b')!.updatedAt, null, 'other users are untouched')
  })

  it('rejects uploads that are not supported images', async () => {
    const { store } = memoryStore()
    const never = async () => {
      throw new Error('should not run')
    }
    assert.equal((await handleAvatarUpload('text/plain', new Uint8Array([1]), 'user-a', store, never)).status, 400)
    assert.equal((await handleAvatarUpload('image/svg+xml', new Uint8Array([1]), 'user-a', store, never)).status, 400)
    assert.equal((await handleAvatarUpload('image/jpeg', new Uint8Array(), 'user-a', store, never)).status, 400)
    const invalid = async () => {
      throw new InvalidAvatarError('bad')
    }
    assert.equal((await handleAvatarUpload('image/jpeg', new Uint8Array([1]), 'user-a', store, invalid)).status, 400)
  })
})

describe('processAvatar', () => {
  it('center-crops to a small square JPEG and strips metadata', async () => {
    const noisy = Buffer.alloc(1600 * 900 * 3)
    for (let i = 0; i < noisy.length; i += 1) noisy[i] = (i * 7919) % 256
    const input = await sharp(noisy, { raw: { width: 1600, height: 900, channels: 3 } })
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-gps-owner' } } })
      .png()
      .toBuffer()
    const out = await processAvatar(input)
    const meta = await sharp(out.bytes).metadata()
    assert.equal(out.mimeType, 'image/jpeg')
    assert.equal(meta.format, 'jpeg')
    assert.equal(meta.width, AVATAR_SIZE)
    assert.equal(meta.height, AVATAR_SIZE)
    assert.equal(meta.exif, undefined)
    assert.ok(out.bytes.length <= MAX_AVATAR_BYTES, `size ${out.bytes.length}`)
  })

  it('rejects bytes that are not an image', async () => {
    await assert.rejects(processAvatar(Buffer.from('definitely not an image')), InvalidAvatarError)
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')
    await assert.rejects(processAvatar(svg), InvalidAvatarError)
  })
})

const SECRET = 'test-session-secret'
const SESSION = '0123456789abcdef0123456789abcdef'

async function listen(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<{ base: string; close: () => Promise<void> }> {
  const server = createServer(handler)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  }
}

describe('gateway profile routes', () => {
  it('serves the profile and avatar from the gateway; the worker only sees GET /api/me', async () => {
    const workerCalls: string[] = []
    const worker = await listen((req, res) => {
      workerCalls.push(`${req.method} ${req.url}`)
      const ok = req.headers.authorization === `Bearer ${SECRET}` && req.headers['x-pocket-session'] === SESSION
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' })
      res.end(JSON.stringify(ok ? { ok: true, account: { userId: 'user-a', folderId: 'root-a' } } : { ok: false, code: 'NOT_AUTHORIZED' }))
    })
    const { store } = memoryStore()
    const app: AppContext = {
      secret: SECRET,
      sessions: new DeviceSessions(),
      prisma: {} as AppContext['prisma'],
      thumbnailCache: {} as AppContext['thumbnailCache'],
      mode: 'gateway',
      authWorkerUrl: worker.base,
      devices: {} as AppContext['devices'],
      folders: {} as AppContext['folders'],
      profiles: store,
      processAvatar,
    }
    const gateway = await listen((req, res) => void handleRequest(req, res, app))
    try {
      const headers = { authorization: `Bearer ${SECRET}`, 'x-pocket-session': SESSION }
      const patched = await fetch(`${gateway.base}/api/profile`, {
        method: 'PATCH',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({ displayName: 'Jack' }),
      })
      assert.equal(patched.status, 200)
      assert.equal(((await patched.json()) as { profile: { name: string } }).profile.name, 'Jack')

      const photo = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#d9e0ff' } }).png().toBuffer()
      const uploaded = await fetch(`${gateway.base}/api/profile/avatar`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'image/png' },
        body: photo,
      })
      assert.equal(uploaded.status, 200)
      assert.equal(((await uploaded.json()) as { profile: { avatar: string } }).profile.avatar, 'image')

      const avatar = await fetch(`${gateway.base}/api/profile/avatar`, { headers })
      assert.equal(avatar.status, 200)
      assert.equal(avatar.headers.get('content-type'), 'image/jpeg')
      assert.equal((await sharp(Buffer.from(await avatar.arrayBuffer())).metadata()).width, AVATAR_SIZE)

      const tooBig = await fetch(`${gateway.base}/api/profile/avatar`, {
        method: 'PUT',
        headers: { ...headers, 'content-type': 'image/png' },
        body: Buffer.alloc(5 * 1024 * 1024 + 1),
      })
      assert.equal(tooBig.status, 413)

      assert.equal((await fetch(`${gateway.base}/api/profile`, { headers: { 'x-pocket-session': SESSION } })).status, 401)
      const signedOut = await fetch(`${gateway.base}/api/profile`, {
        headers: { authorization: `Bearer ${SECRET}`, 'x-pocket-session': 'f'.repeat(32) },
      })
      assert.equal(signedOut.status, 401)
      assert.ok(workerCalls.every((call) => call === 'GET /api/me'), workerCalls.join(', '))
    } finally {
      await gateway.close()
      await worker.close()
    }
  })
})
