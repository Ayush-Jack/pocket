import * as Crypto from 'expo-crypto'
import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
import { isSessionId, sessionIdFromBytes } from './session'

const KEY = 'pocket_session'

/** Web export (screenshots only) has no SecureStore; keep the id in memory there. */
let memory: string | null = null

async function read(): Promise<string | null> {
  if (Platform.OS === 'web') return memory
  return SecureStore.getItemAsync(KEY)
}

async function write(value: string): Promise<void> {
  if (Platform.OS === 'web') {
    memory = value
    return
  }
  await SecureStore.setItemAsync(KEY, value)
}

/** The per-device session id, kept in the OS keychain/keystore. Never a Telegram credential. */
export async function loadDeviceSession(): Promise<string> {
  const existing = await read()
  if (isSessionId(existing)) return existing
  return rotateDeviceSession()
}

/** New id after sign-out, like the web clearing its cookie. */
export async function rotateDeviceSession(): Promise<string> {
  const id = sessionIdFromBytes(Crypto.getRandomBytes(16))
  await write(id)
  return id
}
