import { describe, expect, it, vi } from 'vitest'
import { API_UNAVAILABLE, canResetStep, createPocketClient, normalizeBaseUrl, parseUploadResult, promptFor } from './api'

const SESSION = 'a'.repeat(32)

function fakeFetch(body: unknown, status = 200) {
  return vi.fn(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }))
}

function client(fetchImpl: ReturnType<typeof fakeFetch>, baseUrl = 'https://pocket.example.com/') {
  return createPocketClient({ baseUrl, sessionId: SESSION, fetch: fetchImpl as unknown as typeof fetch })
}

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

describe('createPocketClient', () => {
  it('refuses a bad session id', () => {
    expect(() => createPocketClient({ baseUrl: 'https://x.dev', sessionId: 'nope' })).toThrow()
  })

  it('sends the pocket_session cookie and no server secret', async () => {
    const f = fakeFetch({ ok: true, ready: true, step: 'ready' })
    const status = await client(f).authStatus(true)
    expect(status.ready).toBe(true)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://pocket.example.com/session?start=1')
    const headers = init.headers as Record<string, string>
    expect(headers.cookie).toBe(`pocket_session=${SESSION}`)
    expect(Object.keys(headers).map((k) => k.toLowerCase())).not.toContain('authorization')
  })

  it('treats an unreachable or HTML response as a cold start', async () => {
    const status = await client(fakeFetch('<html>502</html>', 502)).authStatus()
    expect(status).toMatchObject({ ok: true, ready: false, step: 'starting', message: API_UNAVAILABLE })
  })

  it('posts sign-in values as JSON', async () => {
    const f = fakeFetch({ ok: true, ready: false, step: 'code', delivery: 'Telegram' })
    const status = await client(f).submitAuth({ value: '+911234567890' })
    expect(status.step).toBe('code')
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ value: '+911234567890' }))
  })

  it('loads account and files together', async () => {
    const account = { userId: 'u', telegramUserId: '42', folderId: 'f', folderName: 'Pocket' }
    const result = await client(fakeFetch({ ok: true, account, files: [] })).drive()
    expect(result).toEqual({ ok: true, data: { account, files: [] } })
  })

  it('passes server messages through when the drive fails', async () => {
    const result = await client(fakeFetch({ ok: false, message: 'Sign in with your Telegram account first.' })).drive()
    expect(result).toEqual({ ok: false, message: 'Sign in with your Telegram account first.' })
  })

  it('deletes by encoded id', async () => {
    const f = fakeFetch({ ok: true })
    expect((await client(f).deleteFile('a/b')).ok).toBe(true)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://pocket.example.com/files/a%2Fb')
    expect(init.method).toBe('DELETE')
  })

  it('accepts a direct gateway upload ticket and builds ticket headers', async () => {
    const c = client(fakeFetch({ ok: true, uploadUrl: 'https://gateway.example.com/api/files', ticket: 't.1.sig' }))
    const target = await c.uploadTarget()
    expect(target).toEqual({ uploadUrl: 'https://gateway.example.com/api/files', ticket: 't.1.sig' })
    expect(c.uploadRequest('my file.pdf', target)).toEqual({
      url: 'https://gateway.example.com/api/files',
      headers: { 'x-file-name': 'my%20file.pdf', 'x-upload-ticket': 't.1.sig' },
    })
  })

  it('ignores a loopback ticket URL when the app points at a real host', async () => {
    const c = client(fakeFetch({ ok: true, uploadUrl: 'http://127.0.0.1:4000/api/files', ticket: 't' }))
    const target = await c.uploadTarget()
    expect(target).toBeNull()
    expect(c.uploadRequest('a.txt', target)).toEqual({
      url: 'https://pocket.example.com/files/upload',
      headers: { cookie: `pocket_session=${SESSION}`, 'x-file-name': 'a.txt' },
    })
  })

  it('builds download and preview URLs', () => {
    const c = client(fakeFetch({}))
    expect(c.fileUrl('id 1', 'download')).toBe('https://pocket.example.com/files/id%201/download')
    expect(c.fileUrl('x', 'preview')).toBe('https://pocket.example.com/files/x/preview')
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
