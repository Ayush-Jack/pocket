import { router } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useCallback } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { HomeBar, NAV_CLEARANCE } from '../../components/headers'
import { BootLoader } from '../../components/boot-loader'
import { MediaGrid } from '../../components/media-grid'
import { isMedia, itemCount, visibleFiles, type DriveFile } from '../../lib/files'
import { tap } from '../../lib/haptics'
import { openViewer } from '../../lib/navigation'
import { usePocket } from '../../state/pocket'
import { colors, text } from '../../theme'

/** Timeline of every photo and video, newest first, grouped by day. */
export default function Photos() {
  const insets = useSafeAreaInsets()
  const { client, drive, driveError, loadingDrive, refresh } = usePocket()
  const media = visibleFiles(drive?.files ?? [], 'all').filter((file) => isMedia(file.mimeType))
  const status = drive ? `${itemCount(media.length)} · Backed up to Telegram` : loadingDrive ? 'Loading…' : (driveError ?? 'Connecting…')
  const initial = (drive?.account.folderName.trim()[0] ?? 'P').toUpperCase()
  const open = useCallback((file: DriveFile) => openViewer(file, 'all'), [])

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />
      <HomeBar
        status={status}
        initial={initial}
        onUpload={() => {
          tap()
          router.push('/create')
        }}
        onAccount={() => router.push('/settings')}
      />
      {!drive || !client ? (
        driveError && !loadingDrive ? (
          <Text style={[text.muted, styles.message]} accessibilityRole="alert">
            {driveError}
          </Text>
        ) : (
          <BootLoader message="Loading your photos…" background={colors.clay} />
        )
      ) : media.length === 0 ? (
        <Text style={[text.muted, styles.message]}>No photos or videos yet. Tap + to back some up to your Telegram.</Text>
      ) : (
        <MediaGrid
          files={media}
          client={client}
          onOpen={open}
          refreshing={loadingDrive}
          onRefresh={() => void refresh()}
          bottomInset={NAV_CLEARANCE + insets.bottom}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.clay },
  message: { padding: 24, textAlign: 'center' },
})
