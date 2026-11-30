import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import type { DeviceInfo } from './api'

const TOKEN_KEY = 'pocket_device_token'
/** Cookie-style session id from the MVP, before device tokens. Removed on first load. */
const LEGACY_SESSION_KEY = 'pocket_session'

/** Web export (screenshots only) has no SecureStore; keep the token in memory there. */
let memory: string | null = null

/** The gateway device token, kept in the iOS Keychain / Android Keystore. Never a Telegram credential. */
export async function loadDeviceToken(): Promise<string | null> {
  if (Platform.OS === 'web') return memory
  await SecureStore.deleteItemAsync(LEGACY_SESSION_KEY).catch(() => undefined)
  return SecureStore.getItemAsync(TOKEN_KEY)
}

/** Saves a new token, or removes it when given null (sign-out or revoked). */
export async function saveDeviceToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    memory = token
    return
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token)
  else await SecureStore.deleteItemAsync(TOKEN_KEY)
}

/** Name and platform shown for this device on the server (`POST /api/devices`). */
export function deviceInfo(): DeviceInfo {
  if (Platform.OS === 'ios') return { name: Platform.isPad ? 'iPad' : 'iPhone', platform: 'ios' }
  // Platform.constants is undefined in the web export (used for screenshots).
  const constants = (Platform.constants ?? {}) as { Brand?: string; Model?: string }
  const name = [constants.Brand, constants.Model].filter(Boolean).join(' ').trim()
  return { name: (name || 'Android').slice(0, 64), platform: 'android' }
}
