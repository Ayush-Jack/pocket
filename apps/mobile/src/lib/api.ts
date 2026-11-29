import { SESSION_COOKIE, isSessionId } from './session'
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

export interface Result<T> {
  ok: boolean
  data?: T
  message?: string
}

export interface UploadTarget {
  uploadUrl: string
  ticket: string
}

export const API_UNAVAILABLE = 'The drive API is temporarily unavailable. Retrying…'

/**
 * Validates EXPO_PUBLIC_API_URL. It is the public Pocket origin (the web app), which
 * holds SESSION_SECRET server-side and forwards to the API gateway. Nothing secret ships in the app.
 */
export function normalizeBaseUrl(raw: string | undefined): string {
  const value = raw?.trim()
  if (!value) throw new Error('Set EXPO_PUBLIC_API_URL to your Pocket URL.')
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

function isLoopback(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

export interface PocketClientOptions {
  baseUrl: string
  sessionId: string
  fetch?: typeof fetch
}

export type PocketClient = ReturnType<typeof createPocketClient>

/**
 * Talks to the same routes the web app's browser code uses, with the same
 * `pocket_session` cookie, so web and mobile share one backend, one DB and one
 * per-device Telegram session model.
 */
export function createPocketClient(options: PocketClientOptions) {
  const baseUrl = normalizeBaseUrl(options.baseUrl)
  if (!isSessionId(options.sessionId)) throw new Error('The device session id is not valid.')
  const doFetch = options.fetch ?? fetch
  const authHeaders: Record<string, string> = { cookie: `${SESSION_COOKIE}=${options.sessionId}` }

  function url(pathname: string): string {
    return `${baseUrl}${pathname}`
  }

  async function json<T>(pathname: string, init: RequestInit = {}): Promise<T> {
    const headers = { ...authHeaders, ...(init.headers as Record<string, string> | undefined) }
    const response = await doFetch(url(pathname), { ...init, headers, cache: 'no-store' })
    const text = await response.text()
    try {
      return JSON.parse(text) as T
    } catch {
      throw new Error(API_UNAVAILABLE)
    }
  }

  async function authStatus(start = false): Promise<AuthStatus> {
    try {
      return normalizeAuth(await json<Partial<AuthStatus>>(start ? '/session?start=1' : '/session'))
    } catch {
      // Cold starts look like outages; keep the sign-in screen polling like the web form does.
      return { ok: true, ready: false, step: 'starting', hint: null, delivery: null, retry: false, message: API_UNAVAILABLE }
    }
  }

  async function submitAuth(body: { value?: string; firstName?: string; lastName?: string; reset?: boolean }): Promise<AuthStatus> {
    try {
      return normalizeAuth(
        await json<Partial<AuthStatus>>('/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
    } catch {
      return { ok: false, ready: false, step: 'offline', hint: null, delivery: null, retry: false, message: 'Could not reach the server. Try again.' }
    }
  }

  async function logout(): Promise<boolean> {
    try {
      const result = await json<{ ok?: boolean }>('/session', { method: 'DELETE' })
      return result.ok === true
    } catch {
      return false
    }
  }

  async function drive(): Promise<Result<DriveData>> {
    try {
      const result = await json<{ ok?: boolean; account?: Account; files?: DriveFile[]; message?: string }>('/files')
      if (!result.ok || !result.account || !Array.isArray(result.files)) {
        return { ok: false, message: result.message ?? 'The drive could not be loaded.' }
      }
      return { ok: true, data: { account: result.account, files: result.files } }
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : API_UNAVAILABLE }
    }
  }

  async function deleteFile(id: string): Promise<Result<null>> {
    try {
      const result = await json<{ ok?: boolean; message?: string }>(`/files/${encodeURIComponent(id)}`, { method: 'DELETE' })
      return result.ok ? { ok: true, data: null, message: 'Deleted.' } : { ok: false, message: result.message ?? 'The file was not deleted.' }
    } catch {
      return { ok: false, message: 'The file was not deleted.' }
    }
  }

  /** Short-lived signed ticket that lets the app send bytes straight to the gateway. */
  async function uploadTarget(): Promise<UploadTarget | null> {
    try {
      const data = await json<{ ok?: boolean; uploadUrl?: string; ticket?: string }>('/files/upload')
      if (!data.ok || !data.uploadUrl || !data.ticket) return null
      const target = new URL(data.uploadUrl)
      if (target.protocol !== 'https:' && target.protocol !== 'http:') return null
      if (isLoopback(target.hostname) && !isLoopback(new URL(baseUrl).hostname)) return null
      return { uploadUrl: data.uploadUrl, ticket: data.ticket }
    } catch {
      return null
    }
  }

  /** Direct-to-gateway with a ticket, or the web's same-origin upload route as fallback. */
  function uploadRequest(fileName: string, target: UploadTarget | null): { url: string; headers: Record<string, string> } {
    const name = encodeURIComponent(fileName)
    if (target) return { url: target.uploadUrl, headers: { 'x-file-name': name, 'x-upload-ticket': target.ticket } }
    return { url: url('/files/upload'), headers: { ...authHeaders, 'x-file-name': name } }
  }

  function fileUrl(id: string, kind: 'download' | 'preview'): string {
    return url(`/files/${encodeURIComponent(id)}/${kind}`)
  }

  return { baseUrl, authHeaders, authStatus, submitAuth, logout, drive, deleteFile, uploadTarget, uploadRequest, fileUrl }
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
