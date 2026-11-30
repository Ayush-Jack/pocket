import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

/** Light tap for navigation and toggles. */
export function tap(): void {
  if (Platform.OS !== 'web') void Haptics.selectionAsync().catch(() => undefined)
}

/** Stronger feedback for actions that change data (share, delete, upload done). */
export function impact(): void {
  if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined)
}
