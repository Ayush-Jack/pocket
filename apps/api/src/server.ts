import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, rmSync } from 'node:fs'
import { createServer, request as httpRequest, type IncomingMessage, type OutgoingHttpHeaders, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { MAX_UPLOAD_BYTES, UPLOAD_DEADLINE_MS } from '@telegram-drive/types'
import { AppError, createTelegramStorageService } from '@telegram-drive/telegram'
import {
  clearUserAvatar,
  createDevice,
  createMetadataClient,
  createUploadedFile,
  createUserFolder,
  deleteUserFolder,
  findDeviceByTokenHash,
  findUserFolderByName,
  getAccount,
  getFileForUser,
  getUserAvatarImage,
  getUserProfile,
  listFiles,
  listFolderFiles,
  listUserFolders,
  markFileDeleted,
  moveUserFiles,
  renameUserFolder,
  revokeDevice,
  saveSignedInAccount,
  setUserAvatarImage,
  syncSavedMessagesFiles,
  touchDevice,
  updateFileThumbnail,
  updateUserProfile,
  userOwnsFolder,
} from '@telegram-drive/metadata'
import { DeviceSessions } from './device-sessions'
import {
  applyDeviceAuth,
  issueDeviceToken,
  publicDevice,
  readDeviceInput,
  revokeDeviceToken,
  type DeviceStore,
} from './device-tokens'
import { mimeTypeFor, sanitizeFileName } from './file-name'
import { handleFolderRequest, isFolderRoute, type FolderAccount, type FolderStore } from './folders'
import { processAvatar } from './avatar-image'
import {
  handleAvatarUpload,
  handleProfileRequest,
  isProfileRoute,
  MAX_AVATAR_UPLOAD_BYTES,
  type AvatarProcessor,
  type ProfileStore,
} from './profile'
import { isDeviceSessionId, loadEnvFile, readThumbnailRuntimeConfig, repoRoot, sessionRuntimeConfig } from './runtime-config'
import { ThumbnailCache } from './thumbnail-cache'
import { drainThumbnailQueue } from './thumbnail-jobs'

type StorageService = ReturnType<typeof createTelegramStorageService>

type MetadataClient = ReturnType<typeof createMetadataClient>
type ServiceMode = 'all' | 'worker' | 'gateway'

async function main(): Promise<void> {
  loadEnvFile()
  const secret = process.env.SESSION_SECRET?.trim() ?? ''
  if (secret.length < 16) {
    throw new AppError('CONFIG_MISSING', 'Set SESSION_SECRET in the project .env file before starting the API.')
  }
  if (!process.env.DATABASE_URL?.trim()) {
    throw new AppError('CONFIG_MISSING', 'Set DATABASE_URL in the project .env file before starting the API.')
  }

  const apiUrl = new URL(process.env.API_URL?.trim() || 'http://localhost:4000')
  const port = Number(process.env.PORT) || Number(apiUrl.port) || 4000
  const sessions = new DeviceSessions()
  const prisma = createMetadataClient()
  const thumbnailConfig = readThumbnailRuntimeConfig()
  const thumbnailCache = new ThumbnailCache(thumbnailConfig)
  const mode = readServiceMode()
  const authWorkerUrl = process.env.AUTH_WORKER_URL?.trim() ?? ''
  const devices: DeviceStore = {
    create: (input) => createDevice(prisma, input),
    findByTokenHash: (tokenHash) => findDeviceByTokenHash(prisma, tokenHash),
    touch: (id, seenAt) => touchDevice(prisma, id, seenAt),
    revoke: (id, revokedAt) => revokeDevice(prisma, id, revokedAt),
  }
  const folders: FolderStore = {
    list: (userId, rootId) => listUserFolders(prisma, userId, rootId),
    findByName: (userId, rootId, name) => findUserFolderByName(prisma, userId, rootId, name),
    create: (userId, rootId, name) => createUserFolder(prisma, userId, rootId, name),
    rename: (userId, rootId, id, name) => renameUserFolder(prisma, userId, rootId, id, name),
    remove: (userId, rootId, id) => deleteUserFolder(prisma, userId, rootId, id),
    owns: (userId, rootId, folderId) => userOwnsFolder(prisma, userId, rootId, folderId),
    moveFiles: (userId, fileIds, folderId) => moveUserFiles(prisma, userId, fileIds, folderId),
    listFiles: (userId, folderId) => listFolderFiles(prisma, userId, folderId),
  }
  const profiles: ProfileStore = {
    get: (userId) => getUserProfile(prisma, userId),
    update: (userId, changes) => updateUserProfile(prisma, userId, changes),
    setImage: (userId, bytes, mimeType) => setUserAvatarImage(prisma, userId, bytes, mimeType),
    clearAvatar: (userId) => clearUserAvatar(prisma, userId),
    getImage: (userId) => getUserAvatarImage(prisma, userId),
  }

  const server = createServer((request, response) => {
    void handleRequest(request, response, { secret, sessions, prisma, thumbnailCache, mode, authWorkerUrl, devices, folders, profiles, processAvatar })
  })

  const shutdown = async () => {
    server.close()
    await sessions.closeAll()
    await prisma.$disconnect()
    process.exit(0)
  }
  process.once('SIGINT', () => {
    void shutdown()
  })
  process.once('SIGTERM', () => {
    void shutdown()
  })

  server.requestTimeout = UPLOAD_DEADLINE_MS
  server.headersTimeout = 60_000
  server.listen(port, '0.0.0.0', () => {
    process.stdout.write(`${JSON.stringify({ ok: true, operation: 'api.listen', port, sessions: 'per-device' })}\n`)
  })
}

export interface AppContext {
  secret: string
  sessions: DeviceSessions
  prisma: MetadataClient
  thumbnailCache: ThumbnailCache
  mode: ServiceMode
  authWorkerUrl: string
  devices: DeviceStore
  folders: FolderStore
  profiles: ProfileStore
  processAvatar: AvatarProcessor
}

export async function handleRequest(request: IncomingMessage, response: ServerResponse, app: AppContext): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://localhost')
  let pathName = url.pathname
  setCorsHeaders(request, response)
  if (request.method === 'OPTIONS') {
    response.writeHead(204)
    response.end()
    return
  }
  try {
    if ((request.method === 'GET' || request.method === 'HEAD') && (pathName === '/health' || pathName === '/keepalive')) {
      handleKeepAlive(response, app, request.method)
      return
    }
    if (app.mode !== 'worker' && pathName.startsWith('/api/')) {
      // Device tokens are handled only where the public traffic lands. The worker still accepts SESSION_SECRET only.
      const next = await handleDeviceAuth(request, response, app, pathName)
      if (next === null) return
      pathName = next
      // Folders are DB-only, so the gateway answers them itself and the auth worker stays unchanged.
      if (isFolderRoute(request.method ?? 'GET', pathName)) {
        await handleFolders(request, response, app, pathName)
        return
      }
      // Profiles are DB-only too, so they never reach the auth worker.
      if (isProfileRoute(pathName)) {
        await handleProfile(request, response, app, pathName)
        return
      }
    }
    if (app.mode === 'gateway' && pathName.startsWith('/api/')) {
      await proxyToAuthWorker(request, response, app)
      return
    }
    if (app.mode === 'worker' && !pathName.startsWith('/api/')) {
      sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
      return
    }
    const ticketSession = verifyUploadTicket(request.headers['x-upload-ticket']?.toString(), app.secret)
    const bearerAuthorized = authorized(request.headers.authorization, app.secret)
    if (!bearerAuthorized && !ticketSession) {
      sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Authorization is required.' })
      return
    }
    if (!bearerAuthorized && !(request.method === 'POST' && pathName === '/api/files')) {
      sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Authorization is required.' })
      return
    }
    const sessionId = ticketSession ?? request.headers['x-pocket-session']?.toString() ?? ''
    if (!isDeviceSessionId(sessionId)) {
      sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Sign in on this device first.' })
      return
    }
    if (request.method === 'GET' && pathName === '/api/auth') {
      const startSignIn = url.searchParams.get('start') === '1'
      if (!startSignIn && !app.sessions.exists(sessionId)) {
        sendJson(response, 200, {
          ok: true,
          ready: false,
          step: 'phone',
          hint: null,
          delivery: null,
          retry: false,
          message: null,
        })
        return
      }
      const service = await app.sessions.get(sessionId)
      handleAuthStatus(response, service)
      return
    }
    if (request.method === 'DELETE' && pathName === '/api/auth') {
      await handleAuthLogout(response, app, sessionId)
      return
    }
    if (request.method === 'POST' && pathName === '/api/auth') {
      await handleAuthSubmit(request, response, app, sessionId)
      return
    }
    const service = await app.sessions.get(sessionId)
    if (!serviceReady(service)) {
      sendJson(response, 401, {
        ok: false,
        code: 'NOT_AUTHORIZED',
        message: 'Sign in with your Telegram account first.',
      })
      return
    }

    if (request.method === 'GET' && pathName === '/api/me') {
      await handleMe(response, app, service, sessionId)
      return
    }
    if (request.method === 'GET' && pathName === '/api/files') {
      await handleList(response, app, service, sessionId)
      return
    }
    if (request.method === 'POST' && pathName === '/api/files') {
      await handleUpload(request, response, app, service, sessionId)
      return
    }

    const downloadMatch = /^\/api\/files\/([^/]+)\/download$/.exec(pathName)
    if (request.method === 'GET' && downloadMatch?.[1]) {
      await handleDownload(request, response, app, service, sessionId, decodeURIComponent(downloadMatch[1]))
      return
    }
    const previewMatch = /^\/api\/files\/([^/]+)\/preview$/.exec(pathName)
    if (request.method === 'GET' && previewMatch?.[1]) {
      await handlePreview(request, response, app, service, sessionId, decodeURIComponent(previewMatch[1]))
      return
    }
    const fileMatch = /^\/api\/files\/([^/]+)$/.exec(pathName)
    if (request.method === 'DELETE' && fileMatch?.[1]) {
      await handleDelete(response, app, service, sessionId, decodeURIComponent(fileMatch[1]))
      return
    }

    sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
  } catch (error) {
    const safe = error instanceof AppError
      ? error
      : new AppError('API_FAILED', 'The request could not be completed.')
    const status = safe.code === 'FILE_TOO_LARGE' ? 413 : safe.code === 'INVALID_FILE_NAME' || safe.code === 'AUTH_NOT_WAITING' ? 400 : safe.code === 'UNAUTHORIZED' ? 401 : 500
    sendJson(response, status, { ok: false, code: safe.code, message: safe.message })
  }
}

/**
 * Mobile device routes plus the device-token swap. Returns the path to keep routing,
 * or null when a response was already sent.
 */
async function handleDeviceAuth(
  request: IncomingMessage,
  response: ServerResponse,
  app: AppContext,
  pathName: string,
): Promise<string | null> {
  if (request.method === 'POST' && pathName === '/api/devices') {
    const input = readDeviceInput(await readSmallJson(request))
    if (!input) {
      sendJson(response, 400, { ok: false, code: 'INVALID_DEVICE', message: 'Send a device name and platform (ios or android).' })
      return null
    }
    const { token, device } = await issueDeviceToken(app.devices, input)
    sendJson(response, 201, { ok: true, token, device: publicDevice(device) })
    return null
  }
  const auth = await applyDeviceAuth(request.headers, app.devices, app.secret)
  if (auth.kind === 'rejected') {
    sendJson(response, 401, { ok: false, code: 'DEVICE_SIGNED_OUT', message: 'This device was signed out. Sign in again.' })
    return null
  }
  if (pathName !== '/api/devices/current') return pathName
  if (auth.kind !== 'device') {
    sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Authorization is required.' })
    return null
  }
  if (request.method === 'GET') {
    sendJson(response, 200, { ok: true, device: publicDevice(auth.device) })
    return null
  }
  if (request.method === 'DELETE') {
    // Revoke first so the token is dead even if the worker is asleep, then end the Telegram login
    // through the normal sign-out route.
    await revokeDeviceToken(app.devices, auth.device)
    request.url = '/api/auth'
    return '/api/auth'
  }
  sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
  return null
}

async function handleFolders(
  request: IncomingMessage,
  response: ServerResponse,
  app: AppContext,
  pathName: string,
): Promise<void> {
  if (!authorized(request.headers.authorization, app.secret)) {
    sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Authorization is required.' })
    return
  }
  const sessionId = request.headers['x-pocket-session']?.toString() ?? ''
  if (!isDeviceSessionId(sessionId)) {
    sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Sign in on this device first.' })
    return
  }
  const resolved = await resolveFolderAccount(app, request.headers.authorization ?? '', sessionId)
  if ('status' in resolved) {
    sendJson(response, resolved.status, resolved.body)
    return
  }
  const method = (request.method ?? 'GET').toUpperCase()
  let body: unknown = null
  if (method === 'POST' || method === 'PATCH') {
    try {
      body = await readSmallJson(request)
    } catch {
      sendJson(response, 400, { ok: false, code: 'INVALID_REQUEST', message: 'Send a JSON body.' })
      return
    }
  }
  const reply = await handleFolderRequest(method, pathName, body, resolved.account, app.folders)
  sendJson(response, reply.status, reply.body)
}

async function handleProfile(
  request: IncomingMessage,
  response: ServerResponse,
  app: AppContext,
  pathName: string,
): Promise<void> {
  if (!authorized(request.headers.authorization, app.secret)) {
    sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Authorization is required.' })
    return
  }
  const sessionId = request.headers['x-pocket-session']?.toString() ?? ''
  if (!isDeviceSessionId(sessionId)) {
    sendJson(response, 401, { ok: false, code: 'UNAUTHORIZED', message: 'Sign in on this device first.' })
    return
  }
  const method = (request.method ?? 'GET').toUpperCase()
  const resolved = await resolveFolderAccount(app, request.headers.authorization ?? '', sessionId)
  if ('status' in resolved) {
    sendJson(response, resolved.status, resolved.body)
    return
  }
  const { userId } = resolved.account

  if (pathName === '/api/profile/avatar' && (method === 'GET' || method === 'HEAD')) {
    const image = await app.profiles.getImage(userId)
    if (!image) {
      sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'No profile photo.' })
      return
    }
    response.writeHead(200, {
      'content-type': image.mimeType,
      'content-length': image.bytes.length,
      'cache-control': 'private, max-age=86400',
      etag: `"${image.updatedAt.getTime()}"`,
    })
    response.end(method === 'HEAD' ? undefined : Buffer.from(image.bytes))
    return
  }
  if (pathName === '/api/profile/avatar' && (method === 'PUT' || method === 'POST')) {
    let input: Buffer
    try {
      input = await readLimitedBody(request, MAX_AVATAR_UPLOAD_BYTES)
    } catch {
      sendJson(response, 413, { ok: false, code: 'IMAGE_TOO_LARGE', message: 'Use a photo under 5 MB.' })
      return
    }
    const reply = await handleAvatarUpload(request.headers['content-type'], input, userId, app.profiles, app.processAvatar)
    sendJson(response, reply.status, reply.body)
    return
  }
  let body: unknown = null
  if (method === 'PATCH') {
    try {
      body = await readSmallJson(request)
    } catch {
      sendJson(response, 400, { ok: false, code: 'INVALID_REQUEST', message: 'Send a JSON body.' })
      return
    }
  }
  const reply = await handleProfileRequest(method, pathName, body, userId, app.profiles)
  sendJson(response, reply.status, reply.body)
}

/**
 * Who is signed in on this session. The gateway has no Telegram client, so it asks the worker's
 * existing GET /api/me (retrying while a free worker wakes up); "all" mode checks locally.
 */
async function resolveFolderAccount(
  app: AppContext,
  authorization: string,
  sessionId: string,
): Promise<{ account: FolderAccount } | { status: number; body: Record<string, unknown> }> {
  const notSignedIn = { status: 401, body: { ok: false, code: 'NOT_AUTHORIZED', message: 'Sign in with your Telegram account first.' } }
  if (app.mode !== 'gateway') {
    const service = await app.sessions.get(sessionId)
    if (!serviceReady(service)) return notSignedIn
    const account = await ensureAccount(app, service, sessionId)
    return { account: { userId: account.userId, folderId: account.folderId } }
  }
  const unavailable = { status: 502, body: { ok: false, code: 'UPSTREAM_FAILED', message: 'Auth worker is unavailable.' } }
  if (!app.authWorkerUrl) {
    return { status: 500, body: { ok: false, code: 'CONFIG_MISSING', message: 'Set AUTH_WORKER_URL for gateway mode.' } }
  }
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const upstream = await fetch(new URL('/api/me', app.authWorkerUrl), {
        headers: { authorization, 'x-pocket-session': sessionId },
        signal: AbortSignal.timeout(45_000),
      })
      if (upstream.status === 401) return notSignedIn
      if (upstream.ok) {
        const payload = (await upstream.json()) as { account?: { userId?: unknown; folderId?: unknown } }
        const { userId, folderId } = payload.account ?? {}
        if (typeof userId === 'string' && typeof folderId === 'string') return { account: { userId, folderId } }
        return unavailable
      }
      if (upstream.status !== 502 && upstream.status !== 503 && upstream.status !== 504) return unavailable
    } catch {
      // Network error or timeout while the worker wakes; retry below.
    }
    if (attempt < 3) await sleep(800 * attempt)
  }
  return unavailable
}

async function proxyToAuthWorker(request: IncomingMessage, response: ServerResponse, app: AppContext): Promise<void> {
  if (!app.authWorkerUrl) {
    sendJson(response, 500, {
      ok: false,
      code: 'CONFIG_MISSING',
      message: 'Set AUTH_WORKER_URL for gateway mode.',
    })
    return
  }
  const incoming = new URL(request.url ?? '/', 'http://localhost')
  const target = new URL(incoming.pathname + incoming.search, app.authWorkerUrl)
  const method = (request.method ?? 'GET').toUpperCase()
  const idempotent = method === 'GET' || method === 'HEAD' || method === 'OPTIONS'
  // Free Render workers take a while to wake; retry idempotent auth probes a few times.
  const attempts = idempotent ? 3 : 1

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const outcome = await attemptAuthWorkerProxy(request, response, target, { idempotent, attempt, attempts })
    if (outcome === 'done') return
    if (attempt < attempts) {
      await sleep(800 * attempt)
    }
  }

  if (!response.headersSent) {
    sendJson(response, 502, {
      ok: false,
      code: 'UPSTREAM_FAILED',
      message: 'Auth worker is unavailable.',
    })
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function attemptAuthWorkerProxy(
  request: IncomingMessage,
  response: ServerResponse,
  target: URL,
  options: { idempotent: boolean; attempt: number; attempts: number },
): Promise<'done' | 'retry'> {
  const secure = target.protocol === 'https:'
  const headers: OutgoingHttpHeaders = { ...request.headers }
  delete headers.host

  return new Promise<'done' | 'retry'>((resolve) => {
    const proxy = (secure ? httpsRequest : httpRequest)(
      {
        protocol: target.protocol,
        hostname: target.hostname,
        ...(target.port ? { port: Number(target.port) } : {}),
        path: `${target.pathname}${target.search}`,
        method: request.method,
        headers,
        timeout: 45_000,
      },
      (upstream) => {
        const status = upstream.statusCode ?? 502
        // Render may return a platform HTML 502 while the free worker is still booting.
        if (
          options.idempotent &&
          options.attempt < options.attempts &&
          (status === 502 || status === 503 || status === 504)
        ) {
          upstream.resume()
          resolve('retry')
          return
        }
        response.writeHead(status, upstream.headers)
        upstream.pipe(response)
        upstream.on('end', () => resolve('done'))
        upstream.on('error', () => {
          if (!response.writableEnded) response.end()
          resolve('done')
        })
      },
    )

    proxy.on('timeout', () => {
      proxy.destroy()
    })

    proxy.on('error', () => {
      if (options.idempotent && options.attempt < options.attempts && !response.headersSent) {
        resolve('retry')
        return
      }
      if (!response.headersSent) {
        sendJson(response, 502, {
          ok: false,
          code: 'UPSTREAM_FAILED',
          message: 'Auth worker is unavailable.',
        })
      } else if (!response.writableEnded) {
        response.end()
      }
      resolve('done')
    })

    if (options.idempotent) {
      proxy.end()
    } else {
      request.pipe(proxy)
    }
  })
}

function serviceReady(service: StorageService): boolean {
  return service.getAuthorizationState() === 'authorizationStateReady'
}

function handleAuthStatus(response: ServerResponse, service: StorageService): void {
  const status = service.authStatus()
  sendJson(response, 200, { ok: true, ...status })
}

async function handleAuthSubmit(request: IncomingMessage, response: ServerResponse, app: AppContext, sessionId: string): Promise<void> {
  const body = await readSmallJson(request)
  const record = body && typeof body === 'object' ? body as Record<string, unknown> : {}
  if (record.reset === true) {
    await app.sessions.destroy(sessionId)
    sendJson(response, 200, {
      ok: true,
      ready: false,
      step: 'phone',
      hint: null,
      delivery: null,
      retry: false,
      message: null,
    })
    return
  }
  const service = await app.sessions.get(sessionId)
  service.beginSignIn()
  try {
    if (typeof record.firstName === 'string') {
      await service.submitRegistration(record.firstName, typeof record.lastName === 'string' ? record.lastName : '')
    } else if (typeof record.value === 'string') {
      await service.submitSignIn(record.value)
    } else {
      throw new AppError('AUTH_NOT_WAITING', 'Enter the value Telegram is asking for.')
    }
    sendJson(response, 200, { ok: true, ...service.authStatus() })
  } catch (error) {
    const safe = error instanceof AppError ? error : new AppError('API_FAILED', 'The request could not be completed.')
    sendJson(response, 200, { ok: false, ...service.authStatus(), message: safe.message })
  }
}

async function handleAuthLogout(response: ServerResponse, app: AppContext, sessionId: string): Promise<void> {
  await app.sessions.destroy(sessionId)
  sendJson(response, 200, {
    ok: true,
    ready: false,
    step: 'phone',
    hint: null,
    delivery: null,
    retry: false,
    message: null,
  })
}

async function handleMe(response: ServerResponse, app: AppContext, service: StorageService, sessionId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  sendJson(response, 200, { ok: true, account })
}

async function handleList(response: ServerResponse, app: AppContext, service: StorageService, sessionId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  try {
    const scan = await service.listFiles()
    const mapped = scan.files
      .map((doc) => {
        try {
          const cleanName = sanitizeFileName(doc.name)
          return {
            ...doc,
            name: cleanName,
            mimeType: mimeTypeFor(cleanName),
          }
        } catch {
          return null
        }
      })
      .filter((doc): doc is NonNullable<typeof doc> => doc !== null)
    await syncSavedMessagesFiles(app.prisma, account.userId, account.folderId, mapped, { complete: scan.complete })
  } catch (error) {
    // If Telegram history sync fails transiently, change nothing and still return stored metadata.
    const code = error instanceof AppError ? error.code : 'SYNC_FAILED'
    process.stdout.write(`${JSON.stringify({ ok: false, operation: 'files.sync', code })}\n`)
  }
  const files = await listFiles(app.prisma, account.userId)
  if (app.thumbnailCache.queueEnabled()) {
    for (const file of files) {
      if (!file.mimeType.startsWith('image/') || file.thumbnailStatus !== 'PENDING') continue
      void app.thumbnailCache.enqueue(file.id).catch(() => undefined)
    }
    void drainThumbnailQueue(app.prisma, app.thumbnailCache, service, account.userId, 2).catch(() => undefined)
  }
  sendJson(response, 200, { ok: true, files })
}

async function handleUpload(request: IncomingMessage, response: ServerResponse, app: AppContext, service: StorageService, sessionId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  let fileName: string
  try {
    fileName = sanitizeFileName(request.headers['x-file-name']?.toString() ?? '')
  } catch {
    throw new AppError('INVALID_FILE_NAME', 'That file name was not accepted.')
  }
  const declared = declaredLength(request.headers['content-length'])
  if (declared !== null && declared > MAX_UPLOAD_BYTES) {
    sendJson(response, 413, { ok: false, code: 'FILE_TOO_LARGE', message: 'This file is larger than 2 GB.' })
    request.destroy()
    return
  }

  const tempDir = path.join(repoRoot(), '.tdlib-data', 'tmp', randomBytes(8).toString('hex'))
  const tempPath = path.join(tempDir, fileName)
  mkdirSync(tempDir, { recursive: true })
  let size = 0
  try {
    size = await writeUpload(request, tempPath)
    if (size === 0) throw new AppError('FILE_NOT_FOUND', 'The file was not found.')
    if (declared !== null && declared !== size) {
      throw new AppError('UPLOAD_FAILED', 'The file was not saved to Telegram.')
    }
    const uploaded = await service.uploadFile(tempPath)
    const file = await saveUploadedMetadataWithRetry(app.prisma, account.userId, account.folderId, {
      name: fileName,
      mimeType: mimeTypeFor(fileName),
      size,
      telegramChatId: uploaded.chatId,
      telegramMessageId: uploaded.messageId,
      telegramFileId: uploaded.fileId,
      telegramRemoteId: uploaded.remoteId,
      status: 'UPLOADED',
    })
    if (file.mimeType.startsWith('image/')) {
      void app.thumbnailCache.enqueue(file.id).catch(() => undefined)
      void drainThumbnailQueue(app.prisma, app.thumbnailCache, service, account.userId, 1).catch(() => undefined)
    }
    sendJson(response, 201, { ok: true, file })
  } finally {
    rmSync(tempDir, { recursive: true, force: true })
  }
}

async function handlePreview(request: IncomingMessage, response: ServerResponse, app: AppContext, service: StorageService, sessionId: string, fileId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  const file = await getFileForUser(app.prisma, account.userId, fileId)
  if (!file) {
    sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
    return
  }
  if (file.mimeType.startsWith('image/')) {
    const served = await tryServeImageThumbnail(response, app, service, account.userId, file)
    if (served) return
  }
  await streamSavedDocument(request, response, app, service, account.userId, file, true)
}

async function handleDownload(request: IncomingMessage, response: ServerResponse, app: AppContext, service: StorageService, sessionId: string, fileId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  const file = await getFileForUser(app.prisma, account.userId, fileId)
  if (!file) {
    sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
    return
  }
  await streamSavedDocument(request, response, app, service, account.userId, file, false)
}

async function streamSavedDocument(
  request: IncomingMessage,
  response: ServerResponse,
  app: AppContext,
  service: StorageService,
  userId: string,
  file: NonNullable<Awaited<ReturnType<typeof getFileForUser>>>,
  inline: boolean,
): Promise<void> {
  let downloaded: Awaited<ReturnType<StorageService['downloadSavedDocument']>>
  try {
    downloaded = await service.downloadSavedDocument(file.telegramMessageId, file.telegramRemoteId)
  } catch (error) {
    if (error instanceof AppError && error.code === 'FILE_NOT_FOUND') {
      await markFileDeleted(app.prisma, userId, file.id).catch(() => undefined)
      sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
      return
    }
    throw error
  }
  const range = readByteRange(request.headers.range, downloaded.size)
  if (request.headers.range && !range) {
    response.writeHead(416, { 'content-range': `bytes */${downloaded.size}` })
    response.end()
    return
  }
  const start = range?.start ?? 0
  const end = range?.end ?? downloaded.size - 1
  const length = end - start + 1
  response.writeHead(range ? 206 : 200, {
    'content-type': file.mimeType,
    'content-length': String(length),
    'accept-ranges': 'bytes',
    ...(range ? { 'content-range': `bytes ${start}-${end}/${downloaded.size}` } : {}),
    'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${file.name}"`,
  })
  createReadStream(downloaded.path, { start, end }).pipe(response)
}

async function tryServeImageThumbnail(
  response: ServerResponse,
  app: AppContext,
  service: StorageService,
  userId: string,
  file: NonNullable<Awaited<ReturnType<typeof getFileForUser>>>,
): Promise<boolean> {
  const cachedMeta = await app.thumbnailCache.getMeta(file.id).catch(() => null)
  const effectiveStatus = cachedMeta?.status ?? file.thumbnailStatus
  const effectiveThumbFileId = cachedMeta?.fileId ?? file.thumbnailFileId
  const effectiveMimeType = cachedMeta?.mimeType ?? file.thumbnailMimeType
  if (!cachedMeta) {
    process.stdout.write(`${JSON.stringify({ ok: true, operation: 'thumbnail.cache_miss', fileId: file.id })}\n`)
  }

  if (effectiveStatus === 'READY' && effectiveThumbFileId) {
    try {
      const thumb = await service.downloadFile(effectiveThumbFileId)
      response.writeHead(200, {
        'content-type': effectiveMimeType || 'image/jpeg',
        'content-length': String(thumb.size),
        'cache-control': 'private, max-age=86400',
      })
      response.end(Buffer.from(thumb.bytes))
      process.stdout.write(`${JSON.stringify({ ok: true, operation: 'thumbnail.cache_hit', fileId: file.id })}\n`)
      return true
    } catch {
      await updateFileThumbnail(app.prisma, userId, file.id, {
        thumbnailStatus: 'FAILED',
        thumbnailFileId: null,
        thumbnailMimeType: null,
        thumbnailError: 'THUMBNAIL_STREAM_FAILED',
      }).catch(() => undefined)
    }
  }

  if (effectiveStatus === 'PENDING' || effectiveStatus === 'FAILED' || effectiveStatus === 'MISSING') {
    const locked = await app.thumbnailCache.acquireLock(file.id).catch(() => false)
    if (locked) {
      await updateFileThumbnail(app.prisma, userId, file.id, {
        thumbnailStatus: 'PENDING',
        thumbnailError: null,
      }).catch(() => undefined)
      await app.thumbnailCache.enqueue(file.id).catch(() => undefined)
      void drainThumbnailQueue(app.prisma, app.thumbnailCache, service, userId, 1).catch(() => undefined)
      process.stdout.write(`${JSON.stringify({ ok: true, operation: 'thumbnail.lock_acquired', fileId: file.id })}\n`)
    } else {
      process.stdout.write(`${JSON.stringify({ ok: true, operation: 'thumbnail.lock_skipped', fileId: file.id })}\n`)
    }
  }

  return false
}

function readByteRange(header: string | undefined, size: number): { start: number; end: number } | null {
  if (!header) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!match || size <= 0) return null
  let start = match[1] ? Number(match[1]) : Number.NaN
  let end = match[2] ? Number(match[2]) : size - 1
  if (!match[1] && match[2]) {
    const suffix = Number(match[2])
    start = Math.max(0, size - suffix)
    end = size - 1
  }
  if (!Number.isFinite(start) || start < 0 || start >= size) return null
  end = Math.min(end, size - 1)
  if (!Number.isFinite(end) || end < start) return null
  return { start, end }
}

async function handleDelete(response: ServerResponse, app: AppContext, service: StorageService, sessionId: string, fileId: string): Promise<void> {
  const account = await ensureAccount(app, service, sessionId)
  const file = await getFileForUser(app.prisma, account.userId, fileId)
  if (!file) {
    sendJson(response, 404, { ok: false, code: 'NOT_FOUND', message: 'Not found.' })
    return
  }
  await service.deleteFile(file.telegramMessageId)
  const deleted = await markFileDeleted(app.prisma, account.userId, file.id)
  sendJson(response, 200, { ok: true, file: deleted })
}

async function ensureAccount(app: AppContext, service: StorageService, sessionId: string) {
  const identity = await service.getCurrentUser()
  const existing = await getAccount(app.prisma, identity.telegramUserId)
  if (existing) return existing
  const sessionDir = path.dirname(sessionRuntimeConfig(sessionId).databaseDirectory)
  return saveSignedInAccount(app.prisma, identity, sessionDir)
}

async function saveUploadedMetadataWithRetry(
  prisma: MetadataClient,
  userId: string,
  folderId: string,
  input: Record<string, unknown>,
) {
  let lastError: unknown = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await createUploadedFile(prisma, userId, folderId, input)
    } catch (error) {
      lastError = error
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)))
      }
    }
  }
  throw lastError
}

function setCorsHeaders(request: IncomingMessage, response: ServerResponse): void {
  const origin = request.headers.origin
  if (!origin) return
  response.setHeader('access-control-allow-origin', origin)
  response.setHeader('vary', 'Origin')
  response.setHeader('access-control-allow-methods', 'POST, OPTIONS')
  response.setHeader('access-control-allow-headers', 'content-type, content-length, x-file-name, x-upload-ticket')
  response.setHeader('access-control-max-age', '600')
}

function verifyUploadTicket(ticket: string | undefined, secret: string): string | null {
  if (!ticket) return null
  const parts = ticket.split('.')
  if (parts.length !== 3) return null
  const [sessionId, expRaw, sig] = parts
  if (!sessionId || !expRaw || !sig || !isDeviceSessionId(sessionId)) return null
  const expiresAt = Number(expRaw)
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null
  const expected = createHmac('sha256', secret).update(`${sessionId}.${expRaw}`).digest('hex')
  if (expected.length !== sig.length) return null
  const left = Buffer.from(sig, 'utf8')
  const right = Buffer.from(expected, 'utf8')
  if (!timingSafeEqual(left, right)) return null
  return sessionId
}

function authorized(header: string | undefined, secret: string): boolean {
  if (!header?.startsWith('Bearer ')) return false
  const token = header.slice('Bearer '.length).trim()
  const left = createHash('sha256').update(token).digest()
  const right = createHash('sha256').update(secret).digest()
  return timingSafeEqual(left, right)
}

function declaredLength(header: string | undefined): number | null {
  if (!header) return null
  const value = Number(header)
  if (!Number.isFinite(value) || value < 0) return null
  return value
}

function writeUpload(request: IncomingMessage, dest: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const file = createWriteStream(dest)
    let size = 0
    let failed = false

    const fail = (error: AppError) => {
      if (failed) return
      failed = true
      request.pause()
      file.destroy()
      reject(error)
    }

    request.on('data', (chunk: Buffer) => {
      if (failed) return
      size += chunk.length
      if (size > MAX_UPLOAD_BYTES) {
        fail(new AppError('FILE_TOO_LARGE', 'This file is larger than 2 GB.'))
        return
      }
      if (!file.write(chunk)) request.pause()
    })
    file.on('drain', () => {
      if (!failed) request.resume()
    })
    request.on('end', () => {
      if (!failed) file.end()
    })
    request.on('error', () => fail(new AppError('API_FAILED', 'The request could not be completed.')))
    file.on('error', () => fail(new AppError('API_FAILED', 'The request could not be completed.')))
    file.on('finish', () => {
      if (!failed) resolve(size)
    })
  })
}

function readSmallJson(request: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 8192) {
        reject(new AppError('API_FAILED', 'The request could not be completed.'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown)
      } catch {
        reject(new AppError('API_FAILED', 'The request could not be completed.'))
      }
    })
    request.on('error', () => reject(new AppError('API_FAILED', 'The request could not be completed.')))
  })
}

/** Reads the whole body, rejecting (and dropping the connection) once it passes maxBytes. */
function readLimitedBody(request: IncomingMessage, maxBytes: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const declared = declaredLength(request.headers['content-length'])
    if (declared !== null && declared > maxBytes) {
      reject(new AppError('FILE_TOO_LARGE', 'The upload is too large.'))
      request.resume()
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    let failed = false
    request.on('data', (chunk: Buffer) => {
      if (failed) return
      size += chunk.length
      if (size > maxBytes) {
        failed = true
        reject(new AppError('FILE_TOO_LARGE', 'The upload is too large.'))
        request.resume()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => {
      if (!failed) resolve(Buffer.concat(chunks))
    })
    request.on('error', () => reject(new AppError('API_FAILED', 'The request could not be completed.')))
  })
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(payload)
}

function handleKeepAlive(response: ServerResponse, app: AppContext, method: string): void {
  // Public ping for UptimeRobot / Render free keep-awake. Never mutates auth cookies or TDLib logins.
  const pulse = app.mode === 'worker' || app.mode === 'all' ? app.sessions.heartbeat() : { live: 0, ready: 0 }
  const payload = JSON.stringify({
    ok: true,
    mode: app.mode,
    liveSessions: pulse.live,
    readySessions: pulse.ready,
  })
  response.writeHead(200, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  })
  // HEAD must carry the same status and headers as GET, but no body.
  response.end(method === 'HEAD' ? undefined : payload)
}

function readServiceMode(): ServiceMode {
  const raw = process.env.SERVICE_MODE?.trim().toLowerCase()
  if (raw === 'worker' || raw === 'gateway' || raw === 'all') return raw
  return 'all'
}

if (import.meta.url === pathToFileURL(path.resolve(process.argv[1] ?? '')).href) {
  main().catch((error: unknown) => {
    const safe = error instanceof AppError
      ? error
      : new AppError('API_FAILED', 'The request could not be completed.')
    process.stderr.write(`${JSON.stringify({ ok: false, code: safe.code, message: safe.message })}\n`)
    process.exitCode = 1
  })
}
