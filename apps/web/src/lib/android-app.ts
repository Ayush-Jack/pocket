/** Always points at the newest GitHub release's APK, so the link never changes between releases. */
export const DEFAULT_ANDROID_APK_URL = 'https://github.com/Ayush-Jack/pocket/releases/latest/download/pocket-android.apk'

/** GitHub page of the newest release (notes + the APK under Assets). */
export const ANDROID_RELEASES_URL = 'https://github.com/Ayush-Jack/pocket/releases/latest'

/** The app's minimum Android version (React Native minSdk 24) and the sideload hint. */
export const ANDROID_APP_NOTE = 'Android 7+ • allow install from unknown sources'

export function androidApkUrl(override: string | undefined): string {
  return override?.trim() || DEFAULT_ANDROID_APK_URL
}

/** NEXT_PUBLIC_ANDROID_APK_URL (optional) is inlined at build time. */
export const ANDROID_APK_URL = androidApkUrl(process.env.NEXT_PUBLIC_ANDROID_APK_URL)
