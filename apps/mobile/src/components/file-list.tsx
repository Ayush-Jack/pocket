import { FlashList } from '@shopify/flash-list'
import type { ReactElement } from 'react'
import { ActionSheetIOS, Alert, Platform, RefreshControl } from 'react-native'
import type { PocketClient } from '../lib/api'
import { isMedia, type DriveFile, type DriveView } from '../lib/files'
import { tap } from '../lib/haptics'
import { openViewer } from '../lib/navigation'
import { useFileActions } from '../state/use-file-actions'
import { colors } from '../theme'
import { FileRow } from './file-row'

/** Vertical list for documents and mixed results. Media rows open the viewer; documents open the share sheet. */
export function FileList({
  files,
  client,
  view,
  q,
  header,
  empty,
  refreshing,
  onRefresh,
  bottomInset = 0,
}: {
  files: DriveFile[]
  client: PocketClient
  view: DriveView
  q?: string
  header?: ReactElement
  empty?: ReactElement
  refreshing?: boolean
  onRefresh?: () => void
  bottomInset?: number
}) {
  const actions = useFileActions()

  function more(file: DriveFile) {
    tap()
    const run = (choice: 'share' | 'delete') => void (choice === 'share' ? actions.download(file) : actions.remove(file))
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: file.name, options: ['Share', 'Move to bin', 'Cancel'], destructiveButtonIndex: 1, cancelButtonIndex: 2 },
        (index) => (index === 0 ? run('share') : index === 1 ? run('delete') : undefined),
      )
      return
    }
    Alert.alert(file.name, undefined, [
      { text: 'Share', onPress: () => run('share') },
      { text: 'Move to bin', style: 'destructive', onPress: () => run('delete') },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  return (
    <FlashList
      data={files}
      keyExtractor={(file) => file.id}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.ink} /> : undefined}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <FileRow
          file={item}
          client={client}
          busy={!!actions.busyFor(item.id)}
          onPress={() => (isMedia(item.mimeType) ? openViewer(item, view, q) : void actions.download(item))}
          onMore={() => more(item)}
        />
      )}
    />
  )
}
