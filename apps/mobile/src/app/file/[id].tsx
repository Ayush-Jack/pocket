import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { useVideoPlayer, VideoView } from 'expo-video'
import { StyleSheet, Text, View } from 'react-native'
import { Screen } from '../../components/screen'
import { Card, Chip, Notice, PillButton } from '../../components/ui'
import type { PocketClient } from '../../lib/api'
import { fileExt, formatSize, isMedia, toView, visibleFiles, type DriveFile } from '../../lib/files'
import { usePocket } from '../../state/pocket'
import { useFileActions } from '../../state/use-file-actions'
import { clay, colors, fonts, text } from '../../theme'

/** Opened item: preview, name, size, Download and Delete, previous/next within the view. */
export default function Viewer() {
  const { id, view: rawView } = useLocalSearchParams<{ id: string; view?: string }>()
  const view = toView(rawView)
  const { client, drive } = usePocket()
  const actions = useFileActions()

  const media = visibleFiles(drive?.files ?? [], view).filter((item) => isMedia(item.mimeType))
  const file = drive?.files.find((item) => item.id === id)
  const index = media.findIndex((item) => item.id === id)

  function close() {
    if (router.canGoBack()) router.back()
    else router.replace('/drive')
  }

  function go(step: number) {
    const next = media[index + step]
    if (next) router.setParams({ id: next.id })
  }

  if (!client || !file || file.status === 'DELETED') {
    return (
      <Screen>
        <Card>
          <Text style={text.muted}>That file could not be found.</Text>
          <PillButton label="Close" onPress={close} />
        </Card>
      </Screen>
    )
  }

  const busy = actions.busyFor(file.id)

  return (
    <Screen>
      <Card>
        <View style={styles.head}>
          <Chip label={fileExt(file.name)} />
          {index >= 0 && media.length > 1 ? (
            <View style={styles.nav}>
              <PillButton label="‹" accessibilityLabel="Previous" mono disabled={index <= 0} onPress={() => go(-1)} />
              <PillButton label="›" accessibilityLabel="Next" mono disabled={index >= media.length - 1} onPress={() => go(1)} />
            </View>
          ) : null}
          <PillButton label="×" accessibilityLabel="Close preview" mono tint={colors.peach} onPress={close} />
        </View>
        <Preview key={file.id} file={file} client={client} />
        <View style={styles.meta}>
          <Text style={styles.name}>{file.name}</Text>
          <Text style={text.mono}>{formatSize(file.size)}</Text>
        </View>
        <View style={styles.actions}>
          <PillButton
            label={busy === 'download' ? 'Downloading…' : 'Download'}
            tint={colors.accent}
            busy={busy === 'download'}
            disabled={!!busy}
            onPress={() => void actions.download(file)}
          />
          <PillButton
            label={busy === 'delete' ? 'Deleting…' : 'Delete'}
            busy={busy === 'delete'}
            disabled={!!busy}
            onPress={() => {
              void actions.remove(file).then((deleted) => {
                if (deleted) close()
              })
            }}
          />
          <PillButton label="Close" onPress={close} />
        </View>
        <Notice message={actions.messageFor(file.id)} />
      </Card>
    </Screen>
  )
}

function Preview({ file, client }: { file: DriveFile; client: PocketClient }) {
  const source = { uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }
  if (file.mimeType.startsWith('image/')) {
    return <Image source={source} style={styles.preview} contentFit="contain" transition={150} accessibilityLabel={file.name} />
  }
  if (file.mimeType.startsWith('video/')) return <VideoPreview source={source} />
  return (
    <View style={[clay.well, styles.preview, styles.docFace]}>
      <Text style={styles.docExt}>{fileExt(file.name)}</Text>
      <Text style={text.small}>Saved in Telegram</Text>
    </View>
  )
}

function VideoPreview({ source }: { source: { uri: string; headers: Record<string, string> } }) {
  const player = useVideoPlayer(source)
  return <VideoView player={player} style={styles.preview} nativeControls contentFit="contain" />
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'space-between' },
  nav: { flexDirection: 'row', gap: 8, marginLeft: 'auto' },
  preview: { width: '100%', aspectRatio: 3 / 4, maxHeight: 560, borderRadius: 20, backgroundColor: colors.well },
  docFace: { alignItems: 'center', justifyContent: 'center', gap: 6, aspectRatio: 4 / 3 },
  docExt: { fontFamily: fonts.monoMedium, fontSize: 22, letterSpacing: 2, color: colors.ink },
  meta: { gap: 4 },
  name: { fontFamily: fonts.display, fontSize: 19, color: colors.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
})
