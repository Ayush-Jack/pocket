import { describe, expect, it, vi } from 'vitest'
import {
  API_UNAVAILABLE,
  SIGNED_OUT_MESSAGE,
  canResetStep,
  createPocketClient,
  isSignedOutResponse,
  normalizeBaseUrl,
  parseProfileResult,
  parseUploadResult,
  promptFor,
} from './api'

const TOKEN = `pkt_${'a'.repeat(43)}`
const NEW_TOKEN = `pkt_${'b'.repeat(43)}`
const device = { name: 'Pixel 8', platform: 'android' as const }

type Reply = { body: unknown; status?: number }

/** Fake fetch that answers each call in order (the last reply repeats). */
function fakeFetch(...replies: Reply[]) {
  let index = 0
  return vi.fn(async (_url: string, _init?: RequestInit) => {
    const reply = replies[Math.min(index, replies.length - 1)]
    index += 1
    const body = typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body)
    return new Response(body, { status: reply.status ?? 200 })
  })
}

function ok(body: unknown): Reply {
  return { body }
}

function setup(f: ReturnType<typeof fakeFetch>, token: string | null = TOKEN, baseUrl = 'https://api.pocket.example.com/') {
  const saved: (string | null)[] = []
  const onSignedOut = vi.fn()
  const c = createPocketClient({
    baseUrl,
    token,
    device,
    saveToken: async (value) => {
      saved.push(value)
    },
    onSignedOut,
    fetch: f as unknown as typeof fetch,
  })
  return { c, saved, onSignedOut }
}

function call(f: ReturnType<typeof fakeFetch>, n: number): [string, RequestInit] {
  return f.mock.calls[n] as unknown as [string, RequestInit]
}

const signedOut401: Reply = { status: 401, body: { ok: false, code: 'DEVICE_SIGNED_OUT', message: 'This device was signed out. Sign in again.' } }

describe('normalizeBaseUrl', () => {
  it('trims trailing slashes and keeps sub-paths', () => {
    expect(normalizeBaseUrl(' https://pocket.example.com/ ')).toBe('https://pocket.example.com')
    expect(normalizeBaseUrl('https://example.com/pocket/')).toBe('https://example.com/pocket')
  })

  it('rejects missing, invalid or non-http values', () => {
    expect(() => normalizeBaseUrl(undefined)).toThrow(/EXPO_PUBLIC_API_URL/)
    expect(() => normalizeBaseUrl('not a url')).toThrow()
    expect(() => normalizeBaseUrl('ftp://example.com')).toThrow()
  })
})

describe('device token sign-in', () => {
  it('asks nothing of the server before the first sign-in', async () => {
    const f = fakeFetch(ok({}))
    const { c } = setup(f, null)
    expect(await c.authStatus()).toMatchObject({ ready: false, step: 'phone' })
    expect(f).not.toHaveBeenCalled()
    expect(c.authHeaders()).toEqual({})
  })

  it('registers the device on first sign-in, stores the token, then calls /api/auth with it', async () => {
    const f = fakeFetch(ok({ ok: true, token: NEW_TOKEN, device: {} }), ok({ ok: true, ready: false, step: 'phone' }))
    const { c, saved } = setup(f, null)
    const status = await c.authStatus(true)
    expect(status.step).toBe('phone')
    const [registerUrl, registerInit] = call(f, 0)
    expect(registerUrl).toBe('https://api.pocket.example.com/api/devices')
    expect(registerInit.method).toBe('POST')
    expect(registerInit.body).toBe(JSON.stringify(device))
    expect(saved).toEqual([NEW_TOKEN])
    const [authUrl, authInit] = call(f, 1)
    expect(authUrl).toBe('https://api.pocket.example.com/api/auth?start=1')
    expect((authInit.headers as Record<string, string>).authorization).toBe(`Bearer ${NEW_TOKEN}`)
    expect(c.authHeaders()).toEqual({ authorization: `Bearer ${NEW_TOKEN}` })
  })

  it('registers only once when sign-in calls overlap', async () => {
    const f = fakeFetch(ok({ ok: true, token: NEW_TOKEN }), ok({ ok: true, ready: false, step: 'phone' }))
    const { c, saved } = setup(f, null)
    await Promise.all([c.authStatus(true), c.submitAuth({ value: '+91' })])
    expect(f.mock.calls.filter(([url]) => String(url).endsWith('/api/devices'))).toHaveLength(1)
    expect(saved).toEqual([NEW_TOKEN])
  })

  it('keeps polling (cold start) when registration fails', async () => {
    const { c, saved } = setup(fakeFetch({ status: 502, body: '<html>502</html>' }), null)
    expect(await c.authStatus(true)).toMatchObject({ ok: true, step: 'starting', message: API_UNAVAILABLE })
    expect(saved).toEqual([])
  })

  it('sends only the device token, never a cookie or server secret', async () => {
    const f = fakeFetch(ok({ ok: true, ready: true, step: 'ready' }))
    const { c } = setup(f)
    expect((await c.authStatus()).ready).toBe(true)
    const [url, init] = call(f, 0)
    expect(url).toBe('https://api.pocket.example.com/api/auth')
    expect(init.headers).toEqual({ authorization: `Bearer ${TOKEN}` })
  })

  it('treats an unreachable or HTML response as a cold start', async () => {
    const { c } = setup(fakeFetch({ status: 502, body: '<html>502</html>' }))
    expect(await c.authStatus()).toMatchObject({ ok: true, ready: false, step: 'starting', message: API_UNAVAILABLE })
  })

  it('posts sign-in values as JSON to /api/auth', async () => {
    const f = fakeFetch(ok({ ok: true, ready: false, step: 'code', delivery: 'Telegram' }))
    const { c } = setup(f)
    expect((await c.submitAuth({ value: '+911234567890' })).step).toBe('code')
    const [url, init] = call(f, 0)
    expect(url).toBe('https://api.pocket.example.com/api/auth')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ value: '+911234567890' }))
  })
})

describe('signed-out handling', () => {
  it('recognizes only token rejections, not "Telegram not signed in yet"', () => {
    expect(isSignedOutResponse(401, JSON.stringify({ code: 'DEVICE_SIGNED_OUT' }))).toBe(true)
    expect(isSignedOutResponse(401, JSON.stringify({ code: 'UNAUTHORIZED' }))).toBe(true)
    expect(isSignedOutResponse(401, JSON.stringify({ code: 'NOT_AUTHORIZED' }))).toBe(false)
    expect(isSignedOutResponse(401, '<html>')).toBe(false)
    expect(isSignedOutResponse(200, JSON.stringify({ code: 'DEVICE_SIGNED_OUT' }))).toBe(false)
  })

  it('clears the token and reports sign-out when the drive gets DEVICE_SIGNED_OUT', async () => {
    const { c, saved, onSignedOut } = setup(fakeFetch(signedOut401))
    expect(await c.drive()).toEqual({ ok: false, message: SIGNED_OUT_MESSAGE })
    expect(saved).toEqual([null])
    expect(onSignedOut).toHaveBeenCalled()
    expect(c.authHeaders()).toEqual({})
    expect(await c.authStatus()).toMatchObject({ ready: false, step: 'phone' })
  })

  it('returns to the phone step when /api/auth rejects the token', async () => {
    const { c, saved } = setup(fakeFetch(signedOut401))
    expect(await c.authStatus()).toMatchObject({ ok: true, ready: false, step: 'phone' })
    expect(saved).toEqual([null])
  })

  it('keeps the token when Telegram is simply not signed in yet', async () => {
    const { c, saved, onSignedOut } = setup(
      fakeFetch({ status: 401, body: { ok: false, code: 'NOT_AUTHORIZED', message: 'Sign in with your Telegram account first.' } }),
    )
    expect(await c.drive()).toEqual({ ok: false, message: 'Sign in with your Telegram account first.' })
    expect(saved).toEqual([])
    expect(onSignedOut).not.toHaveBeenCalled()
  })

  it('noteResponse handles a rejected upload the same way', async () => {
    const { c, saved, onSignedOut } = setup(fakeFetch(ok({})))
    expect(await c.noteResponse(413, JSON.stringify({ code: 'FILE_TOO_LARGE' }))).toBe(false)
    expect(await c.noteResponse(401, JSON.stringify(signedOut401.body))).toBe(true)
    expect(saved).toEqual([null])
    expect(onSignedOut).toHaveBeenCalledTimes(1)
  })
})

describe('sign-out', () => {
  it('revokes this device on the server and forgets the token', async () => {
    const f = fakeFetch(ok({ ok: true, ready: false, step: 'phone' }))
    const { c, saved } = setup(f)
    expect(await c.logout()).toBe(true)
    const [url, init] = call(f, 0)
    expect(url).toBe('https://api.pocket.example.com/api/devices/current')
    expect(init.method).toBe('DELETE')
    expect(init.headers).toEqual({ authorization: `Bearer ${TOKEN}` })
    expect(saved).toEqual([null])
    expect(c.authHeaders()).toEqual({})
  })

  it('forgets the token even when the server is unreachable', async () => {
    const { c, saved } = setup(fakeFetch({ status: 502, body: 'down' }))
    expect(await c.logout()).toBe(false)
    expect(saved).toEqual([null])
  })

  it('does nothing when there is no token', async () => {
    const f = fakeFetch(ok({}))
    expect(await setup(f, null).c.logout()).toBe(true)
    expect(f).not.toHaveBeenCalled()
  })
})

describe('gateway file routes', () => {
  it('loads account and files from /api/me and /api/files', async () => {
    const account = { userId: 'u', telegramUserId: '42', folderId: 'f', folderName: 'Pocket' }
    const f = vi.fn(async (url: string) =>
      new Response(JSON.stringify(url.endsWith('/api/me') ? { ok: true, account } : { ok: true, files: [] })),
    )
    const { c } = setup(f as unknown as ReturnType<typeof fakeFetch>)
    expect(await c.drive()).toEqual({ ok: true, data: { account, files: [] } })
    expect(f.mock.calls.map(([url]) => url).sort()).toEqual([
      'https://api.pocket.example.com/api/files',
      'https://api.pocket.example.com/api/me',
    ])
  })

  it('does not load the drive without a token', async () => {
    const f = fakeFetch(ok({}))
    expect((await setup(f, null).c.drive()).ok).toBe(false)
    expect(f).not.toHaveBeenCalled()
  })

  it('deletes by encoded id', async () => {
    const f = fakeFetch(ok({ ok: true }))
    expect((await setup(f).c.deleteFile('a/b')).ok).toBe(true)
    const [url, init] = call(f, 0)
    expect(url).toBe('https://api.pocket.example.com/api/files/a%2Fb')
    expect(init.method).toBe('DELETE')
  })

  it('uploads straight to /api/files with the device token', () => {
    expect(setup(fakeFetch(ok({}))).c.uploadRequest('my file.pdf')).toEqual({
      url: 'https://api.pocket.example.com/api/files',
      headers: { authorization: `Bearer ${TOKEN}`, 'x-file-name': 'my%20file.pdf' },
    })
  })

  it('builds download and preview URLs', () => {
    const { c } = setup(fakeFetch(ok({})))
    expect(c.fileUrl('id 1', 'download')).toBe('https://api.pocket.example.com/api/files/id%201/download')
    expect(c.fileUrl('x', 'preview')).toBe('https://api.pocket.example.com/api/files/x/preview')
  })
})

describe('folder routes', () => {
  const folder = { id: 'fo1', name: 'Trips', fileCount: 2, createdAt: '2026-11-30T09:00:00.000Z', updatedAt: '2026-11-30T09:00:00.000Z' }

  it('lists folders with the device token', async () => {
    const f = fakeFetch(ok({ ok: true, rootFolderId: 'root', folders: [folder] }))
    const result = await setup(f).c.folders()
    expect(result).toEqual({ ok: true, data: { rootFolderId: 'root', folders: [folder] } })
    const [url, init] = call(f, 0)
    expect(url).toBe('https://api.pocket.example.com/api/folders')
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
  })

  it('treats a gateway without folders as an error, not a crash', async () => {
    const f = fakeFetch({ status: 502, body: '<html>Bad gateway</html>' })
    expect((await setup(f).c.folders()).ok).toBe(false)
  })

  it('creates, renames and deletes with JSON bodies', async () => {
    const f = fakeFetch(ok({ ok: true, folder }), ok({ ok: true, folder: { ...folder, name: 'Goa' } }), ok({ ok: true, movedFiles: 2 }))
    const { c } = setup(f)
    expect((await c.createFolder('Trips')).data?.id).toBe('fo1')
    expect((await c.renameFolder('fo/1', 'Goa')).data?.name).toBe('Goa')
    expect((await c.deleteFolder('fo1')).data).toEqual({ movedFiles: 2 })
    expect(call(f, 0)[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ name: 'Trips' }) })
    expect(call(f, 1)[0]).toBe('https://api.pocket.example.com/api/folders/fo%2F1')
    expect(call(f, 1)[1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ name: 'Goa' }) })
    expect(call(f, 2)[1].method).toBe('DELETE')
  })

  it('passes server messages through, e.g. duplicate names', async () => {
    const f = fakeFetch({ status: 409, body: { ok: false, code: 'FOLDER_EXISTS', message: 'A folder with that name already exists.' } })
    expect(await setup(f).c.createFolder('Trips')).toEqual({ ok: false, message: 'A folder with that name already exists.' })
  })

  it('moves files, with null meaning back to My Drive', async () => {
    const f = fakeFetch(ok({ ok: true, moved: 1, folderId: 'root' }))
    expect((await setup(f).c.moveFiles(['a'], null)).data).toEqual({ moved: 1 })
    expect(call(f, 0)[0]).toBe('https://api.pocket.example.com/api/files/move')
    expect(call(f, 0)[1]).toMatchObject({ method: 'POST', body: JSON.stringify({ fileIds: ['a'], folderId: null }) })
  })

  it('reports sign-out on a rejected token', async () => {
    const f = fakeFetch(signedOut401)
    const { c, onSignedOut } = setup(f)
    expect(await c.moveFiles(['a'], 'fo1')).toEqual({ ok: false, message: SIGNED_OUT_MESSAGE })
    expect(onSignedOut).toHaveBeenCalled()
  })
})

describe('sign-in copy', () => {
  it('matches the web prompts', () => {
    const base = { ok: true, ready: false, hint: null, delivery: null, retry: false }
    expect(promptFor({ ...base, step: 'phone' }).field).toBe('+91...')
    expect(promptFor({ ...base, step: 'code', delivery: 'SMS' }).label).toBe('Enter the code from SMS.')
    expect(promptFor({ ...base, step: 'password', hint: 'cat' }).label).toContain('Hint: cat')
    expect(promptFor({ ...base, step: 'starting' }).field).toBe('')
    expect(canResetStep('code')).toBe(true)
    expect(canResetStep('phone')).toBe(false)
  })
})

describe('parseUploadResult', () => {
  it('reads the saved file', () => {
    const file = { id: '1', name: 'a', mimeType: 'text/plain', size: 1, status: 'UPLOADED', thumbnailStatus: 'NONE', folderId: null }
    expect(parseUploadResult(201, JSON.stringify({ ok: true, file }))).toEqual({ ok: true, data: file })
  })

  it('maps 413 and broken bodies to friendly messages', () => {
    expect(parseUploadResult(413, '')).toEqual({ ok: false, message: 'This file is larger than 2 GB.' })
    expect(parseUploadResult(500, 'oops')).toEqual({ ok: false, message: 'The file was not saved.' })
    expect(parseUploadResult(401, JSON.stringify({ ok: false, message: 'Authorization is required.' }))).toEqual({
      ok: false,
      message: 'Authorization is required.',
    })
  })
})

describe('profile', () => {
  const profile = { name: 'Jack', displayName: 'Jack', telegramName: 'Ayush S', initials: 'J', avatar: 'emoji', avatarEmoji: '🦊', avatarVersion: '7' }

  it('reads and patches the profile with the device token', async () => {
    const f = fakeFetch(ok({ ok: true, profile }), ok({ ok: true, profile: { ...profile, displayName: null } }))
    const { c } = setup(f)
    expect(await c.profile()).toEqual({ ok: true, data: profile })
    const [url0, init0] = call(f, 0)
    expect(url0).toBe('https://api.pocket.example.com/api/profile')
    expect((init0.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`)
    expect((await c.updateProfile({ displayName: null })).data?.displayName).toBeNull()
    const [, init1] = call(f, 1)
    expect(init1.method).toBe('PATCH')
    expect(init1.body).toBe(JSON.stringify({ displayName: null }))
  })

  it('turns an old gateway (no profile route) into a friendly error', async () => {
    const f = fakeFetch({ status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'Not found.' } })
    const { c } = setup(f)
    expect(await c.profile()).toEqual({ ok: false, message: 'Not found.' })
  })

  it('builds the photo upload and photo URLs', () => {
    const { c } = setup(fakeFetch(ok({})))
    expect(c.avatarUploadRequest('image/png')).toEqual({
      url: 'https://api.pocket.example.com/api/profile/avatar',
      headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'image/png' },
    })
    expect(c.avatarUrl('7')).toBe('https://api.pocket.example.com/api/profile/avatar?v=7')
    expect(parseProfileResult(200, JSON.stringify({ ok: true, profile }))).toEqual({ ok: true, data: profile })
    expect(parseProfileResult(413, '')).toEqual({ ok: false, message: 'Use a photo under 5 MB.' })
    expect(parseProfileResult(400, JSON.stringify({ ok: false, message: 'Upload a JPEG, PNG, WebP or GIF photo.' })).message).toContain('JPEG')
  })
})
