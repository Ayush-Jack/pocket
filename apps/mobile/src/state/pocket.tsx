import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { SIGNED_OUT_MESSAGE, createPocketClient, normalizeBaseUrl, type DriveData, type Folder, type PocketClient, type Profile } from '../lib/api'
import { deviceInfo, loadDeviceToken, saveDeviceToken } from '../lib/device'

interface PocketState {
  /** Null until the device token is read from secure storage, or when EXPO_PUBLIC_API_URL is missing. */
  client: PocketClient | null
  configError: string | null
  drive: DriveData | null
  driveError: string | null
  /** The user's folders; empty when the gateway has no folder routes yet. */
  folders: Folder[]
  loadingDrive: boolean
  /** Name and avatar; null until loaded or when the gateway has no profile routes yet. */
  profile: Profile | null
  setProfile: (profile: Profile) => void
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
  const [client, setClient] = useState<PocketClient | null>(null)
  const [drive, setDrive] = useState<DriveData | null>(null)
  const [driveError, setDriveError] = useState<string | null>(null)
  const [folders, setFolders] = useState<Folder[]>([])
  const [loadingDrive, setLoadingDrive] = useState(false)
  const [profile, setProfile] = useState<Profile | null>(null)

  useEffect(() => {
    if (!config.url) return
    const baseUrl = config.url
    void loadDeviceToken().then((token) => {
      setClient(
        createPocketClient({
          baseUrl,
          token,
          device: deviceInfo(),
          saveToken: saveDeviceToken,
          // Revoked or unknown token: drop the drive so the screens send the user back to sign-in.
          onSignedOut: () => {
            setDrive(null)
            setDriveError(SIGNED_OUT_MESSAGE)
          },
        }),
      )
    })
  }, [])

  const refresh = useCallback(async () => {
    if (!client) return
    setLoadingDrive(true)
    const [result, folderList, profileResult] = await Promise.all([client.drive(), client.folders(), client.profile()])
    setLoadingDrive(false)
    // Like folders, the profile is optional: keep the last one on failure.
    if (profileResult.ok && profileResult.data) setProfile(profileResult.data)
    // Folders are optional: an older gateway or a blip keeps the last list instead of failing the drive.
    if (folderList.ok && folderList.data) setFolders(folderList.data.folders)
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
    setDriveError(null)
    setFolders([])
    setProfile(null)
  }, [client])

  const value = useMemo<PocketState>(
    () => ({ client, configError: config.error, drive, driveError, folders, loadingDrive, profile, setProfile, refresh, removeLocal, signOut }),
    [client, drive, driveError, folders, loadingDrive, profile, refresh, removeLocal, signOut],
  )

  return <PocketContext.Provider value={value}>{children}</PocketContext.Provider>
}

export function usePocket(): PocketState {
  const value = useContext(PocketContext)
  if (!value) throw new Error('usePocket must be used inside PocketProvider')
  return value
}
