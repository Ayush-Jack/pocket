import { MaterialIcons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import type { PocketClient } from '../lib/api'
import { fileExt, formatSize, type DriveFile } from '../lib/files'
import { dayTitle } from '../lib/timeline'
import { useVideoThumbnail } from '../lib/video-thumbnail'
import { fonts, type Palette, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

function tint(mimeType: string, colors: Palette): string {
  if (mimeType.startsWith('image/')) return colors.lilac
  if (mimeType.startsWith('video/')) return colors.mint
  if (mimeType.startsWith('audio/')) return colors.accent
  return colors.peach
}

/** One line in Documents / All files / Search: thumbnail or type badge, name, size and date. */
export function FileRow({
  file,
  client,
  onPress,
  onMore,
  busy,
}: {
  file: DriveFile
  client: PocketClient
  onPress: () => void
  onMore: () => void
  busy?: boolean
}) {
  const styles = useStyles(makeStyles)
  const { colors, shadow } = useTheme()
  const image = file.mimeType.startsWith('image/')
  const video = file.mimeType.startsWith('video/')
  const preview = useVideoThumbnail(client, file.id, video)
  const source = image ? { uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() } : video ? preview?.thumbnail : null
  const date = dayTitle(file.createdAt)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={file.name}
      onPress={onPress}
      android_ripple={{ color: shadow.scrim }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.thumb, { backgroundColor: tint(file.mimeType, colors) }]}>
        {source ? (
          <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={file.id} cachePolicy="memory-disk" />
        ) : (
          <Text style={styles.ext}>{fileExt(file.name)}</Text>
        )}
      </View>
      <View style={styles.text}>
        <Text style={styles.name} numberOfLines={1}>
          {file.name}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {busy ? 'Working…' : date === 'Recent' ? formatSize(file.size) : `${formatSize(file.size)} · ${date}`}
        </Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`More for ${file.name}`} onPress={onMore} hitSlop={8} style={styles.more}>
        <MaterialIcons name="more-vert" size={22} color={colors.muted} />
      </Pressable>
    </Pressable>
  )
}

const makeStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10 },
    pressed: { backgroundColor: shadow.scrim },
    thumb: { width: 48, height: 48, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    ext: { fontFamily: fonts.monoMedium, fontSize: 10, letterSpacing: 1, color: colors.ink },
    text: { flex: 1, minWidth: 0, gap: 2 },
    name: { fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink },
    meta: { fontFamily: fonts.mono, fontSize: 11, color: colors.muted },
    more: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  })
