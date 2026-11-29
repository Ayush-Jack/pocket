import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPocketClient, normalizeBaseUrl, type DriveData, type PocketClient } from '../lib/api'
import { loadDeviceSession, rotateDeviceSession } from '../lib/device'

interface PocketState {
  /** Null until the device session is loaded, or when EXPO_PUBLIC_API_URL is missing. */
  client: PocketClient | null
  configError: string | null
  drive: DriveData | null
  driveError: string | null
  loadingDrive: boolean
  refresh: () => Promise<void>
  removeLocal: (id: string) => void
  signOut: () => Promise<void>
}

const PocketContext = createContext<PocketState | null>(null)

function configuredBaseUrl(): { url: string | null; error: string | null } {
  try {
    return { url: normalizeBaseUrl(process.env.EXPO_PUBLIC_API_URL), error: null }
  } catch (error) {
    return { url: null, error: error instanceof Error ? error.message : 'Set EXPO_PUBLIC_API_URL.' }
  }
}

/** EXPO_PUBLIC_* values are inlined at build time, so this is read once. */
const config = configuredBaseUrl()

export function PocketProvider({ children }: { children: ReactNode }) {
  const [sessionId, setSessionId] = useState<string | null>(null)
  const [drive, setDrive] = useState<DriveData | null>(null)
  const [driveError, setDriveError] = useState<string | null>(null)
  const [loadingDrive, setLoadingDrive] = useState(false)

  useEffect(() => {
    void loadDeviceSession().then(setSessionId)
  }, [])

  const client = useMemo(
    () => (config.url && sessionId ? createPocketClient({ baseUrl: config.url, sessionId }) : null),
    [sessionId],
  )

  const refresh = useCallback(async () => {
    if (!client) return
    setLoadingDrive(true)
    const result = await client.drive()
    setLoadingDrive(false)
    if (result.ok && result.data) {
      setDrive(result.data)
      setDriveError(null)
    } else {
      setDriveError(result.message ?? 'The drive could not be loaded.')
    }
  }, [client])

  const removeLocal = useCallback((id: string) => {
    setDrive((current) =>
      current ? { ...current, files: current.files.filter((file) => file.id !== id) } : current,
    )
  }, [])

  const signOut = useCallback(async () => {
    if (client) await client.logout()
    setDrive(null)
    setSessionId(await rotateDeviceSession())
  }, [client])

  const value = useMemo<PocketState>(
    () => ({ client, configError: config.error, drive, driveError, loadingDrive, refresh, removeLocal, signOut }),
    [client, drive, driveError, loadingDrive, refresh, removeLocal, signOut],
  )

  return <PocketContext.Provider value={value}>{children}</PocketContext.Provider>
}

export function usePocket(): PocketState {
  const value = useContext(PocketContext)
  if (!value) throw new Error('usePocket must be used inside PocketProvider')
  return value
}
