import { Alert, Platform } from 'react-native'

/** Asks before deleting; a stray tap on a phone should not remove a file from Telegram. */
export function confirmDelete(name: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`Delete ${name}?`) ?? true)
  return new Promise((resolve) => {
    Alert.alert('Delete file?', `${name} will be removed from Telegram and Pocket.`, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) })
  })
}
