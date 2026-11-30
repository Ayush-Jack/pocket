import { useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FileList } from '../../components/file-list'
import { SubHeader } from '../../components/headers'
import { MediaGrid } from '../../components/media-grid'
import { toView, views, visibleFiles, type DriveFile } from '../../lib/files'
import { openViewer } from '../../lib/navigation'
import { usePocket } from '../../state/pocket'
import { colors, text } from '../../theme'

/** Photos and Videos as a grid; Documents and All files as a list. */
export default function Collection() {
  const insets = useSafeAreaInsets()
  const view = toView(useLocalSearchParams<{ view?: string }>().view)
  const { client, drive, loadingDrive, refresh } = usePocket()
  const files = visibleFiles(drive?.files ?? [], view)
  const title = views.find((item) => item.id === view)?.label ?? 'All files'
  const open = useCallback((file: DriveFile) => openViewer(file, view), [view])
  const empty = <Text style={[text.muted, styles.message]}>Nothing here yet.</Text>

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <SubHeader title={title} />
      {!client ? null : view === 'photos' || view === 'videos' ? (
        files.length === 0 ? (
          empty
        ) : (
          <MediaGrid
            files={files}
            client={client}
            onOpen={open}
            refreshing={loadingDrive}
            onRefresh={() => void refresh()}
            bottomInset={insets.bottom + 16}
          />
        )
      ) : (
        <FileList
          files={files}
          client={client}
          view={view}
          empty={empty}
          refreshing={loadingDrive}
          onRefresh={() => void refresh()}
          bottomInset={insets.bottom + 16}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.clay },
  message: { padding: 24, textAlign: 'center' },
})
