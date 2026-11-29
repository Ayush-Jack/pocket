import assert from 'node:assert/strict'
import { beforeEach, describe, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  getAccount: vi.fn(),
  listDriveFiles: vi.fn(),
  deleteDriveFile: vi.fn(),
}))
vi.mock('@/lib/drive-api', () => api)

import { GET } from './route'
import { DELETE } from './[id]/route'

const account = { userId: 'u', telegramUserId: '42', folderId: 'f', folderName: 'Pocket' }

describe('GET /files', () => {
  beforeEach(() => vi.resetAllMocks())

  it('returns account and files together', async () => {
    api.getAccount.mockResolvedValue({ ok: true, data: account })
    api.listDriveFiles.mockResolvedValue({ ok: true, data: [] })
    assert.deepEqual(await (await GET()).json(), { ok: true, account, files: [] })
  })

  it('passes the API message through when signed out', async () => {
    api.getAccount.mockResolvedValue({ ok: false, message: 'Sign in with your Telegram account first.' })
    api.listDriveFiles.mockResolvedValue({ ok: false })
    assert.deepEqual(await (await GET()).json(), { ok: false, message: 'Sign in with your Telegram account first.' })
  })
})

describe('DELETE /files/[id]', () => {
  beforeEach(() => vi.resetAllMocks())

  it('deletes the file by id', async () => {
    api.deleteDriveFile.mockResolvedValue({ ok: true, data: {} })
    const response = await DELETE(new Request('http://x/files/abc', { method: 'DELETE' }), { params: Promise.resolve({ id: 'abc' }) })
    assert.deepEqual(await response.json(), { ok: true, message: 'Deleted.' })
    assert.deepEqual(api.deleteDriveFile.mock.calls[0], ['abc'])
  })

  it('reports a failed delete', async () => {
    api.deleteDriveFile.mockResolvedValue({ ok: false, message: 'Not found.' })
    const response = await DELETE(new Request('http://x/files/zzz', { method: 'DELETE' }), { params: Promise.resolve({ id: 'zzz' }) })
    assert.deepEqual(await response.json(), { ok: false, message: 'Not found.' })
  })
})
