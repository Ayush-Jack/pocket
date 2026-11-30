import assert from 'node:assert/strict'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, it } from 'vitest'
import { DeviceSessions } from './device-sessions'
import { handleFolderRequest, isFolderRoute, readFolderName, type FolderFile, type FolderStore } from './folders'
import { handleRequest, type AppContext } from './server'

const ROOT = 'root-a'
const OTHER_ROOT = 'root-b'
const alice = { userId: 'user-a', folderId: ROOT }
const bob = { userId: 'user-b', folderId: OTHER_ROOT }

interface MemFolder { id: string; userId: string; parentId: string; name: string; createdAt: Date; updatedAt: Date }
interface MemFile { id: string; userId: string; folderId: string; deleted: boolean }

/** In-memory FolderStore that mirrors the Prisma repository's rules. */
function memoryStore() {
  const folders: MemFolder[] = []
  const files: MemFile[] = [
    { id: 'f1', userId: 'user-a', folderId: ROOT, deleted: false },
    { id: 'f2', userId: 'user-a', folderId: ROOT, deleted: false },
    { id: 'gone', userId: 'user-a', folderId: ROOT, deleted: true },
    { id: 'b1', userId: 'user-b', folderId: OTHER_ROOT, deleted: false },
  ]
  let next = 0
  const count = (id: string) => files.filter((file) => file.folderId === id && !file.deleted).length
  const view = (folder: MemFolder) => ({ id: folder.id, name: folder.name, fileCount: count(folder.id), createdAt: folder.createdAt, updatedAt: folder.updatedAt })
  const mine = (userId: string, rootId: string, id: string) => folders.find((f) => f.id === id && f.userId === userId && f.parentId === rootId)
  const taken = (userId: string, rootId: string, name: string, except?: string) =>
    folders.some((f) => f.userId === userId && f.parentId === rootId && f.name === name && f.id !== except)
  const store: FolderStore = {
    list: async (userId, rootId) => folders.filter((f) => f.userId === userId && f.parentId === rootId).map(view),
    findByName: async (userId, rootId, name) => {
      const found = folders.find((f) => f.userId === userId && f.parentId === rootId && f.name.toLowerCase() === name.toLowerCase())
      return found ? { id: found.id } : null
    },
    create: async (userId, rootId, name) => {
      if (taken(userId, rootId, name)) throw Object.assign(new Error('dup'), { code: 'FOLDER_EXISTS' })
      const now = new Date('2026-11-30T09:00:00Z')
      const folder = { id: `folder-${++next}`, userId, parentId: rootId, name, createdAt: now, updatedAt: now }
      folders.push(folder)
      return view(folder)
    },
    rename: async (userId, rootId, id, name) => {
      const folder = mine(userId, rootId, id)
      if (!folder) return null
      if (taken(userId, rootId, name, id)) throw Object.assign(new Error('dup'), { code: 'FOLDER_EXISTS' })
      folder.name = name
      return view(folder)
    },
    remove: async (userId, rootId, id) => {
      const folder = mine(userId, rootId, id)
      if (!folder) return null
      let movedFiles = 0
      for (const file of files) {
        if (file.userId === userId && file.folderId === id) {
          file.folderId = rootId
          movedFiles += 1
        }
      }
      folders.splice(folders.indexOf(folder), 1)
      return { movedFiles }
    },
    owns: async (userId, rootId, folderId) =>
      (folderId === rootId && (userId === 'user-a' ? rootId === ROOT : rootId === OTHER_ROOT)) || Boolean(mine(userId, rootId, folderId)),
    moveFiles: async (userId, fileIds, folderId) => {
      let moved = 0
      for (const file of files) {
        if (fileIds.includes(file.id) && file.userId === userId && !file.deleted) {
          file.folderId = folderId
          moved += 1
        }
      }
      return moved
    },
    listFiles: async (userId, folderId) =>
      files
        .filter((file) => file.userId === userId && file.folderId === folderId && !file.deleted)
        .map((file): FolderFile => ({ id: file.id, name: `${file.id}.txt`, mimeType: 'text/plain', size: 1, status: 'UPLOADED', thumbnailStatus: 'MISSING', folderId: file.folderId, createdAt: '2026-11-30T09:00:00.000Z' })),
  }
  return { store, files }
}

describe('readFolderName', () => {
  it('trims, collapses spaces and enforces 1–64 chars', () => {
    assert.equal(readFolderName({ name: '  Trip   photos  ' }), 'Trip photos')
    assert.equal(readFolderName({ name: 'हिन्दी नोट्स' }), 'हिन्दी नोट्स')
    assert.equal(readFolderName({ name: 'a'.repeat(64) }), 'a'.repeat(64))
    assert.equal(readFolderName({ name: 'a'.repeat(65) }), null)
    assert.equal(readFolderName({ name: '   ' }), null)
    assert.equal(readFolderName({ name: 'bad\u0000name' }), null)
    assert.equal(readFolderName({ name: 42 }), null)
    assert.equal(readFolderName(null), null)
  })
})

describe('isFolderRoute', () => {
  it('matches only folder routes and the move route', () => {
    assert.equal(isFolderRoute('GET', '/api/folders'), true)
    assert.equal(isFolderRoute('PATCH', '/api/folders/abc'), true)
    assert.equal(isFolderRoute('GET', '/api/folders/abc/files'), true)
    assert.equal(isFolderRoute('POST', '/api/files/move'), true)
    assert.equal(isFolderRoute('DELETE', '/api/files/move'), false)
    assert.equal(isFolderRoute('GET', '/api/files'), false)
    assert.equal(isFolderRoute('GET', '/api/folders/a/b'), false)
  })
})

describe('handleFolderRequest', () => {
  it('creates, lists, renames and rejects duplicates (case-insensitive)', async () => {
    const { store } = memoryStore()
    const created = await handleFolderRequest('POST', '/api/folders', { name: ' Work ' }, alice, store)
    assert.equal(created.status, 201)
    const folder = created.body.folder as { id: string; name: string; fileCount: number }
    assert.equal(folder.name, 'Work')
    assert.equal(folder.fileCount, 0)

    assert.equal((await handleFolderRequest('POST', '/api/folders', { name: 'work' }, alice, store)).status, 409)
    assert.equal((await handleFolderRequest('POST', '/api/folders', { name: '' }, alice, store)).status, 400)
    // Another user may reuse the same name.
    assert.equal((await handleFolderRequest('POST', '/api/folders', { name: 'Work' }, bob, store)).status, 201)

    const listed = await handleFolderRequest('GET', '/api/folders', null, alice, store)
    assert.equal(listed.status, 200)
    assert.equal(listed.body.rootFolderId, ROOT)
    assert.deepEqual((listed.body.folders as { name: string }[]).map((f) => f.name), ['Work'])

    await handleFolderRequest('POST', '/api/folders', { name: 'Home' }, alice, store)
    assert.equal((await handleFolderRequest('PATCH', `/api/folders/${folder.id}`, { name: 'HOME' }, alice, store)).status, 409)
    // Renaming to its own name with different case is allowed.
    const renamed = await handleFolderRequest('PATCH', `/api/folders/${folder.id}`, { name: 'WORK' }, alice, store)
    assert.equal(renamed.status, 200)
    assert.equal((renamed.body.folder as { name: string }).name, 'WORK')
  })

  it('maps a unique-index race to 409', async () => {
    const { store } = memoryStore()
    const racing: FolderStore = { ...store, findByName: async () => null }
    await handleFolderRequest('POST', '/api/folders', { name: 'Same' }, alice, racing)
    assert.equal((await handleFolderRequest('POST', '/api/folders', { name: 'Same' }, alice, racing)).status, 409)
  })

  it('moves files, lists by folder, and delete returns files to the root', async () => {
    const { store, files } = memoryStore()
    const created = await handleFolderRequest('POST', '/api/folders', { name: 'Docs' }, alice, store)
    const id = (created.body.folder as { id: string }).id

    const moved = await handleFolderRequest('POST', '/api/files/move', { fileIds: ['f1', 'f2', 'gone', 'b1'], folderId: id }, alice, store)
    assert.equal(moved.status, 200)
    assert.equal(moved.body.moved, 2) // deleted and other users' files are skipped
    assert.equal(files.find((f) => f.id === 'b1')?.folderId, OTHER_ROOT)

    const inFolder = await handleFolderRequest('GET', `/api/folders/${id}/files`, null, alice, store)
    assert.deepEqual((inFolder.body.files as { id: string }[]).map((f) => f.id), ['f1', 'f2'])

    const back = await handleFolderRequest('POST', '/api/files/move', { fileIds: ['f2'], folderId: null }, alice, store)
    assert.equal(back.body.folderId, ROOT)

    const removed = await handleFolderRequest('DELETE', `/api/folders/${id}`, null, alice, store)
    assert.equal(removed.status, 200)
    assert.equal(removed.body.movedFiles, 1)
    assert.equal(files.find((f) => f.id === 'f1')?.folderId, ROOT)
    assert.equal((await handleFolderRequest('GET', `/api/folders/${id}/files`, null, alice, store)).status, 404)
  })

  it("enforces ownership: other users' folders look missing", async () => {
    const { store } = memoryStore()
    const created = await handleFolderRequest('POST', '/api/folders', { name: 'Private' }, alice, store)
    const id = (created.body.folder as { id: string }).id
    assert.equal((await handleFolderRequest('PATCH', `/api/folders/${id}`, { name: 'Mine' }, bob, store)).status, 404)
    assert.equal((await handleFolderRequest('DELETE', `/api/folders/${id}`, null, bob, store)).status, 404)
    assert.equal((await handleFolderRequest('GET', `/api/folders/${id}/files`, null, bob, store)).status, 404)
    assert.equal((await handleFolderRequest('POST', '/api/files/move', { fileIds: ['b1'], folderId: id }, bob, store)).status, 404)
    // The root itself cannot be renamed or deleted.
    assert.equal((await handleFolderRequest('DELETE', `/api/folders/${ROOT}`, null, alice, store)).status, 404)
  })

  it('validates move input', async () => {
    const { store } = memoryStore()
    for (const body of [{}, { fileIds: [] }, { fileIds: [1] }, { fileIds: Array.from({ length: 201 }, (_, i) => `x${i}`) }]) {
      assert.equal((await handleFolderRequest('POST', '/api/files/move', body, alice, store)).status, 400)
    }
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

describe('gateway folder routes', () => {
  it('resolves the user via the worker /api/me and serves folders without proxying', async () => {
    const workerCalls: string[] = []
    const worker = await listen((req, res) => {
      workerCalls.push(`${req.method} ${req.url} ${req.headers['x-pocket-session']}`)
      const ok = req.headers.authorization === `Bearer ${SECRET}` && req.headers['x-pocket-session'] === SESSION
      res.writeHead(ok ? 200 : 401, { 'content-type': 'application/json' })
      res.end(JSON.stringify(ok ? { ok: true, account: { userId: 'user-a', folderId: ROOT } } : { ok: false, code: 'NOT_AUTHORIZED' }))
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
      folders: store,
      profiles: {} as AppContext['profiles'],
      processAvatar: async () => {
        throw new Error('unused')
      },
    }
    const gateway = await listen((req, res) => void handleRequest(req, res, app))
    try {
      const headers = { authorization: `Bearer ${SECRET}`, 'x-pocket-session': SESSION, 'content-type': 'application/json' }
      const created = await fetch(`${gateway.base}/api/folders`, { method: 'POST', headers, body: JSON.stringify({ name: 'Trips' }) })
      assert.equal(created.status, 201)
      const listed = (await (await fetch(`${gateway.base}/api/folders`, { headers })).json()) as { folders: { name: string }[] }
      assert.deepEqual(listed.folders.map((f) => f.name), ['Trips'])
      assert.deepEqual(workerCalls, [`GET /api/me ${SESSION}`, `GET /api/me ${SESSION}`])

      const noAuth = await fetch(`${gateway.base}/api/folders`, { headers: { 'x-pocket-session': SESSION } })
      assert.equal(noAuth.status, 401)
      const signedOut = await fetch(`${gateway.base}/api/folders`, {
        headers: { authorization: `Bearer ${SECRET}`, 'x-pocket-session': 'f'.repeat(32) },
      })
      assert.equal(signedOut.status, 401)
      assert.equal(((await signedOut.json()) as { code: string }).code, 'NOT_AUTHORIZED')
      const badJson = await fetch(`${gateway.base}/api/folders`, { method: 'POST', headers, body: '{nope' })
      assert.equal(badJson.status, 400)
    } finally {
      await gateway.close()
      await worker.close()
    }
  })
})
