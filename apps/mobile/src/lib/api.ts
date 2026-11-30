import type { Account, DriveFile } from './files'

export interface AuthStatus {
  ok: boolean
  ready: boolean
  step: string
  hint: string | null
  delivery: string | null
  retry: boolean
  message?: string
}

export interface DriveData {
  account: Account
  files: DriveFile[]
}

/** Mirrors DriveFolder in apps/web/src/lib/drive-api.ts. */
export interface Folder {
  id: string
  name: string
  fileCount: number
  createdAt: string
  updatedAt: string
}

/** `GET /api/profile` (gateway). */
export interface Profile {
  name: string
  displayName: string | null
  telegramName: string
  initials: string
  avatar: 'initials' | 'emoji' | 'image'
  avatarEmoji: string | null
  /** Changes on every profile change; part of the photo URL so a new photo is not served from cache. */
  avatarVersion: string
}

export interface Result<T> {
  ok: boolean
  data?: T
  message?: string
}

export const API_UNAVAILABLE = 'The drive API is temporarily unavailable. Retrying…'
export const SIGNED_OUT_MESSAGE = 'This device was signed out. Sign in again.'

/**
 * Validates EXPO_PUBLIC_API_URL. It is the public pocket-api gateway. The app authenticates with
 * its own revocable device token; SESSION_SECRET stays on the servers.
 */
export function normalizeBaseUrl(raw: string | undefined): string {
  const value = raw?.trim()
  if (!value) throw new Error('Set EXPO_PUBLIC_API_URL to your Pocket API gateway URL.')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error('EXPO_PUBLIC_API_URL is not a valid URL.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('EXPO_PUBLIC_API_URL must start with https:// or http://.')
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
}

export interface DeviceInfo {
  name: string
  platform: 'ios' | 'android'
}

/** True when the gateway no longer accepts this device token (revoked, unknown, or malformed). */
export function isSignedOutResponse(status: number, body: string): boolean {
  if (status !== 401) return false
  try {
    const code = (JSON.parse(body) as { code?: unknown }).code
    return code === 'DEVICE_SIGNED_OUT' || code === 'UNAUTHORIZED'
  } catch {
    return false
  }
}

class SignedOutError extends Error {
  constructor() {
    super(SIGNED_OUT_MESSAGE)
  }
}

export interface PocketClientOptions {
  baseUrl: string
  /** Token loaded from secure storage, or null before the first sign-in. */
  token: string | null
  device: DeviceInfo
  /** Persists a new token, or removes it when called with null. */
  saveToken: (token: string | null) => Promise<void>
  /** Called after the token was dropped because the gateway rejected it. */
  onSignedOut?: () => void
  fetch?: typeof fetch
}

export type PocketClient = ReturnType<typeof createPocketClient>

/**
 * Talks straight to the pocket-api gateway with `Authorization: Bearer <device token>`.
 * The token is issued by `POST /api/devices` on the first sign-in and maps to this phone's own
 * Telegram session on the server. No server secret, Telegram session or API hash is in the app.
 */
export function createPocketClient(options: PocketClientOptions) {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  const doFetch = options.fetch ?? fetch
  let token = options.token
  let registering: Promise<string> | null = null

  function url(pathname: string): string {
    return `${baseUrl}${pathname}`
  }

  function authHeaders(): Record<string, string> {
    return token ? { authorization: `Bearer ${token}` } : {}
  }

  async function forgetToken(): Promise<void> {
    token = null
    await options.saveToken(null)
  }

  /** Drops the token when a response says the gateway rejected it. Returns true in that case. */
  async function noteResponse(status: number, body: string): Promise<boolean> {
    if (!token || !isSignedOutResponse(status, body)) return false
    await forgetToken()
    options.onSignedOut?.()
    return true
  }

  /** Registers this device once (`POST /api/devices`) and keeps the token. */
  async function ensureToken(): Promise<string> {
    if (token) return token
    registering ??= (async () => {
      const response = await doFetch(url('/api/devices'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(options.device),
        cache: 'no-store',
      })
      const data = JSON.parse(await response.text()) as { ok?: boolean; token?: unknown }
      if (!data.ok || typeof data.token !== 'string') throw new Error(API_UNAVAILABLE)
      await options.saveToken(data.token)
      token = data.token
      return data.token
    })().finally(() => {
      registering = null
    })
    return registering
  }

  async function json<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const headers = { ...authHeaders(), ...(init.headers as Record<string, string> | undefined) }
    const response = await doFetch(url(pathname), { ...init, headers, cache: 'no-store' })
    const text = await response.text()
    if (await noteResponse(response.status, text)) throw new SignedOutError()
    try {
      return JSON.parse(text) as T
    } catch {
      throw new Error(API_UNAVAILABLE)
    }
  }

  const signedOutStatus: AuthStatus = { ok: true, ready: false, step: 'phone', hint: null, delivery: null, retry: false }

  async function authStatus(start = false): Promise<AuthStatus> {
    // Before the first sign-in there is nothing to ask the server, like the web without a cookie.
    if (!token && !start) return signedOutStatus
    try {
      await ensureToken()
      return normalizeAuth(await json<Partial<AuthStatus>>(start ? '/api/auth?start=1' : '/api/auth'))
    } catch (error) {
      if (error instanceof SignedOutError) return signedOutStatus
      // Cold starts look like outages; keep the sign-in screen polling like the web form does.
      return { ok: true, ready: false, step: 'starting', hint: null, delivery: null, retry: false, message: API_UNAVAILABLE }
    }
  }

  async function submitAuth(body: { value?: string; firstName?: string; lastName?: string; reset?: boolean }): Promise<AuthStatus> {
    try {
      await ensureToken()
      return normalizeAuth(
        await json<Partial<AuthStatus>>('/api/auth', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
    } catch (error) {
      if (error instanceof SignedOutError) return { ...signedOutStatus, ok: false, message: SIGNED_OUT_MESSAGE }
      return { ok: false, ready: false, step: 'offline', hint: null, delivery: null, retry: false, message: 'Could not reach the server. Try again.' }
    }
  }

  /**
   * Revokes this device's token and ends its Telegram session on the server
   * (`DELETE /api/devices/current`). The local token is dropped even if the server is unreachable.
   */
  async function logout(): Promise<boolean> {
    if (!token) return true
    try {
      const result = await json<{ ok?: boolean }>('/api/devices/current', { method: 'DELETE' })
      return result.ok === true
    } catch (error) {
      return error instanceof SignedOutError
    } finally {
      if (token) await forgetToken()
    }
  }

  async function drive(): Promise<Result<DriveData>> {
    if (!token) return { ok: false, message: 'Sign in with your Telegram account first.' }
    try {
      const [me, list] = await Promise.all([
        json<{ ok?: boolean; account?: Account; message?: string }>('/api/me'),
        json<{ ok?: boolean; files?: DriveFile[]; message?: string }>('/api/files'),
      ])
      if (!me.ok || !me.account || !list.ok || !Array.isArray(list.files)) {
        return { ok: false, message: me.message ?? list.message ?? 'The drive could not be loaded.' }
      }
      return { ok: true, data: { account: me.account, files: list.files } }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : API_UNAVAILABLE }
    }
  }

  async function deleteFile(id: string): Promise<Result<null>> {
    try {
      const result = await json<{ ok?: boolean; message?: string }>(`/api/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
      return result.ok ? { ok: true, data: null, message: 'Deleted.' } : { ok: false, message: result.message ?? 'The file was not deleted.' }
    } catch (error) {
      return { ok: false, message: error instanceof SignedOutError ? error.message : 'The file was not deleted.' }
    }
  }

  /** Calls a folder route; any failure becomes a friendly message instead of throwing. */
  async function folderCall<T extends { ok?: boolean; message?: string }>(
    pathname: string,
    init: RequestInit,
    fallback: string,
  ): Promise<Result<T>> {
    try {
      const data = await json<T>(pathname, init)
      return data.ok ? { ok: true, data } : { ok: false, message: data.message ?? fallback }
    } catch (error) {
      return { ok: false, message: error instanceof SignedOutError ? error.message : fallback }
    }
  }

  const jsonBody = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

  /** The user's folders (`GET /api/folders`). Older gateways without folders answer with an error. */
  async function folders(): Promise<Result<{ rootFolderId: string; folders: Folder[] }>> {
    const result = await folderCall<{ ok?: boolean; rootFolderId?: string; folders?: Folder[]; message?: string }>(
      '/api/folders',
      {},
      'Folders could not be loaded.',
    )
    if (!result.ok || !result.data?.rootFolderId || !Array.isArray(result.data.folders)) {
      return { ok: false, message: result.message ?? 'Folders could not be loaded.' }
    }
    return { ok: true, data: { rootFolderId: result.data.rootFolderId, folders: result.data.folders } }
  }

  async function createFolder(name: string): Promise<Result<Folder>> {
    const result = await folderCall<{ ok?: boolean; folder?: Folder; message?: string }>('/api/folders', jsonBody('POST', { name }), 'The folder was not created.')
    return result.ok && result.data?.folder ? { ok: true, data: result.data.folder } : { ok: false, message: result.message ?? 'The folder was not created.' }
  }

  async function renameFolder(id: string, name: string): Promise<Result<Folder>> {
    const result = await folderCall<{ ok?: boolean; folder?: Folder; message?: string }>(
      `/api/folders/${encodeURIComponent(id)}`,
      jsonBody('PATCH', { name }),
      'The folder was not renamed.',
    )
    return result.ok && result.data?.folder ? { ok: true, data: result.data.folder } : { ok: false, message: result.message ?? 'The folder was not renamed.' }
  }

  /** Deletes the folder; its files move back to My Drive. Nothing is deleted in Telegram. */
  async function deleteFolder(id: string): Promise<Result<{ movedFiles: number }>> {
    const result = await folderCall<{ ok?: boolean; movedFiles?: number; message?: string }>(
      `/api/folders/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      'The folder was not deleted.',
    )
    return result.ok ? { ok: true, data: { movedFiles: result.data?.movedFiles ?? 0 } } : { ok: false, message: result.message }
  }

  /** folderId null moves the files out of any folder, back to My Drive. */
  async function moveFiles(fileIds: string[], folderId: string | null): Promise<Result<{ moved: number }>> {
    const result = await folderCall<{ ok?: boolean; moved?: number; message?: string }>(
      '/api/files/move',
      jsonBody('POST', { fileIds, folderId }),
      'The files were not moved.',
    )
    return result.ok ? { ok: true, data: { moved: result.data?.moved ?? 0 } } : { ok: false, message: result.message }
  }

  async function profileCall(pathname: string, init: RequestInit, fallback: string): Promise<Result<Profile>> {
    const result = await folderCall<{ ok?: boolean; profile?: Profile; message?: string }>(pathname, init, fallback)
    return result.ok && result.data?.profile ? { ok: true, data: result.data.profile } : { ok: false, message: result.message ?? fallback }
  }

  /** Name and avatar (`GET /api/profile`). Older gateways without profiles answer with an error. */
  function profile(): Promise<Result<Profile>> {
    return profileCall('/api/profile', {}, 'Your profile could not be loaded.')
  }

  /** displayName null goes back to the Telegram name; an emoji replaces any photo. */
  function updateProfile(changes: { displayName?: string | null; avatarEmoji?: string | null }): Promise<Result<Profile>> {
    return profileCall('/api/profile', jsonBody('PATCH', changes), 'Your profile was not saved.')
  }

  /** Back to initials (clears the photo and the emoji). */
  function clearAvatar(): Promise<Result<Profile>> {
    return profileCall('/api/profile/avatar', { method: 'DELETE' }, 'The avatar was not reset.')
  }

  /** Raw-bytes photo upload (`PUT /api/profile/avatar`); the gateway crops it to a 256 px JPEG. */
  function avatarUploadRequest(mimeType: string): { url: string; headers: Record<string, string> } {
    return { url: url('/api/profile/avatar'), headers: { ...authHeaders(), 'content-type': mimeType } }
  }

  function avatarUrl(version: string): string {
    return url(`/api/profile/avatar?v=${encodeURIComponent(version)}`)
  }

  /** Raw-bytes upload straight to the gateway (`POST /api/files`, 2 GB limit enforced there too). */
  function uploadRequest(fileName: string): { url: string; headers: Record<string, string> } {
    return { url: url('/api/files'), headers: { ...authHeaders(), 'x-file-name': encodeURIComponent(fileName) } }
  }

  function fileUrl(id: string, kind: 'download' | 'preview'): string {
    return url(`/api/files/${encodeURIComponent(id)}/${kind}`)
  }

  return {
    baseUrl,
    authHeaders,
    noteResponse,
    authStatus,
    submitAuth,
    logout,
    drive,
    deleteFile,
    folders,
    createFolder,
    renameFolder,
    deleteFolder,
    moveFiles,
    profile,
    updateProfile,
    clearAvatar,
    avatarUploadRequest,
    avatarUrl,
    uploadRequest,
    fileUrl,
  }
}

function normalizeAuth(data: Partial<AuthStatus>): AuthStatus {
  return {
    ok: data.ok !== false,
    ready: data.ready === true,
    step: data.step ?? 'starting',
    hint: data.hint ?? null,
    delivery: data.delivery ?? null,
    retry: data.retry === true,
    message: data.message,
  }
}

/** Sign-in copy, same wording as the web login form. */
export function promptFor(status: AuthStatus): { label: string; field: string } {
  if (status.step === 'phone') return { label: 'Enter your phone number, including the country code.', field: '+91...' }
  if (status.step === 'code') return { label: `Enter the code from ${status.delivery ?? 'Telegram'}.`, field: 'Code' }
  if (status.step === 'password') return { label: status.hint ? `Enter your password. Hint: ${status.hint}` : 'Enter your password.', field: 'Password' }
  if (status.step === 'email') return { label: 'Enter the email Telegram asked for.', field: 'Email' }
  if (status.step === 'emailCode') return { label: 'Enter the code sent to your email.', field: 'Email code' }
  if (status.step === 'name') return { label: 'This number is new to Telegram. Add your name.', field: 'First name' }
  if (status.step === 'offline') return { label: status.message ?? 'The drive API is temporarily unavailable.', field: '' }
  if (status.step === 'starting' && status.message) return { label: status.message, field: '' }
  return { label: 'Connecting to Telegram…', field: '' }
}

export function canResetStep(step: string): boolean {
  return step === 'code' || step === 'password' || step === 'email' || step === 'emailCode' || step === 'name'
}

/** Parses the JSON body the gateway (or web upload route) returns after an upload. */
/** Reads the `PUT /api/profile/avatar` response. */
export function parseProfileResult(status: number, body: string): Result<Profile> {
  if (status === 413) return { ok: false, message: 'Use a photo under 5 MB.' }
  try {
    const data = JSON.parse(body) as { ok?: boolean; profile?: Profile; message?: string }
    if (status >= 200 && status < 300 && data.ok && data.profile) return { ok: true, data: data.profile }
    return { ok: false, message: data.message ?? 'The photo was not saved.' }
  } catch {
    return { ok: false, message: 'The photo was not saved.' }
  }
}

export function parseUploadResult(status: number, body: string): Result<DriveFile> {
  try {
    const data = JSON.parse(body) as { ok?: boolean; file?: DriveFile; message?: string }
    if (data.ok && data.file) return { ok: true, data: data.file }
    if (status === 413) return { ok: false, message: 'This file is larger than 2 GB.' }
    return { ok: false, message: data.message ?? 'The file was not saved.' }
  } catch {
    return { ok: false, message: status === 413 ? 'This file is larger than 2 GB.' : 'The file was not saved.' }
  }
}
