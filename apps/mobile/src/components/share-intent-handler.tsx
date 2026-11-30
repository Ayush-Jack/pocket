import { File } from 'expo-file-system'
import { router } from 'expo-router'
import { useShareIntentContext } from 'expo-share-intent'
import { useEffect } from 'react'
import { queueShared, sharedToPicked } from '../lib/share-inbox'

function sizeOf(path: string): number {
  try {
    return new File(path).size ?? 0
  } catch {
    return 0
  }
}

/**
 * Android share sheet → Pocket. Moves shared files into the share inbox, clears the native intent
 * right away (so it is handled once), and opens the upload screen. Signed-out users are sent to
 * sign-in by the tabs layout and come back to the upload screen afterwards.
 */
export function ShareIntentHandler() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext()

  useEffect(() => {
    if (!hasShareIntent) return
    const files = sharedToPicked(shareIntent.files ?? [], sizeOf)
    // Text or links shared without a file have nothing to upload; just clear them.
    resetShareIntent()
    if (files.length === 0) return
    queueShared(files)
    router.navigate('/create')
  }, [hasShareIntent, shareIntent, resetShareIntent])

  return null
}
