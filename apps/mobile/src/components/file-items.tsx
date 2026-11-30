import { Image } from 'expo-image'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { PocketClient } from '../lib/api'
import { useVideoThumbnail } from '../lib/video-thumbnail'
import { fileExt, formatSize, type DriveFile, type DriveView } from '../lib/files'
import { clay, colors, fonts, text } from '../theme'
import { Chip, Notice, PillButton } from './ui'

export function cardTint(mimeType: string, view: DriveView): string {
  if (view === 'photos' || mimeType.startsWith('image/')) return colors.lilac
  if (view === 'videos' || mimeType.startsWith('video/')) return colors.mint
  if (view === 'documents') return colors.peach
  return colors.accent
}

/** Photo/video tile like the web masonry card; opens the viewer. */
export function MediaTile({ file, client, onOpen }: { file: DriveFile; client: PocketClient; onOpen: () => void }) {
  const video = file.mimeType.startsWith('video/')
  const thumbnail = useVideoThumbnail(client, file.id, video)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Open ${file.name}`} onPress={onOpen} style={[clay.card, styles.tile]}>
      {video && thumbnail ? (
        <Image source={thumbnail} style={styles.media} contentFit="cover" transition={200} accessibilityLabel={file.name} />
      ) : video ? (
        <View style={[styles.media, styles.videoFace, { backgroundColor: colors.mint }]}>
          <Text style={styles.ext}>{fileExt(file.name)}</Text>
        </View>
      ) : (
        <Image
          source={{ uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }}
          style={styles.media}
          contentFit="cover"
          transition={200}
          recyclingKey={file.id}
          cachePolicy="memory-disk"
          accessibilityLabel={file.name}
        />
      )}
      {video ? (
        <View style={styles.play}>
          <Chip label="Play" tint={colors.clay} />
        </View>
      ) : null}
    </Pressable>
  )
}

/** Document card: badge, name, size and the same Download/Delete actions as the web. */
export function FileCard({
  file,
  view,
  onDownload,
  onDelete,
  busy,
  message,
}: {
  file: DriveFile
  view: DriveView
  onDownload: () => void
  onDelete: () => void
  busy: 'download' | 'delete' | null
  message: string | null
}) {
  return (
    <View style={[clay.card, styles.card, { backgroundColor: cardTint(file.mimeType, view) }]}>
      <View style={styles.cardTop}>
        <View style={[clay.pill, styles.badge]}>
          <Text style={styles.ext}>{fileExt(file.name)}</Text>
        </View>
        <View style={styles.cardText}>
          <Text style={styles.name}>{file.name}</Text>
          <Text style={text.mono} numberOfLines={1}>
            {formatSize(file.size)} · Saved in Telegram
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        <PillButton label={busy === 'download' ? 'Downloading…' : 'Download'} busy={busy === 'download'} disabled={!!busy} onPress={onDownload} />
        <PillButton label={busy === 'delete' ? 'Deleting…' : 'Delete'} busy={busy === 'delete'} disabled={!!busy} onPress={onDelete} />
      </View>
      <Notice message={message} />
    </View>
  )
}

const styles = StyleSheet.create({
  tile: { flex: 1, padding: 8, borderRadius: 24, overflow: 'hidden' },
  media: { width: '100%', aspectRatio: 1, borderRadius: 18, backgroundColor: colors.well },
  videoFace: { alignItems: 'center', justifyContent: 'center' },
  play: { position: 'absolute', left: 18, bottom: 18 },
  card: { padding: 18, gap: 14 },
  cardTop: { flexDirection: 'row', gap: 14, alignItems: 'flex-start' },
  badge: { width: 44, height: 44, borderRadius: 16, justifyContent: 'center', backgroundColor: colors.clay },
  ext: { fontFamily: fonts.monoMedium, fontSize: 10, letterSpacing: 1, color: colors.ink },
  cardText: { flex: 1, minWidth: 0, gap: 4 },
  name: { fontFamily: fonts.display, fontSize: 17, lineHeight: 22, color: colors.ink },
  actions: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
})
