import { MaterialIcons } from '@expo/vector-icons'
import { FlashList } from '@shopify/flash-list'
import { Image } from 'expo-image'
import { useMemo, type ReactElement } from 'react'
import { Pressable, RefreshControl, StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import type { PocketClient } from '../lib/api'
import type { DriveFile } from '../lib/files'
import { buildGridRows, formatDuration, type GridRow } from '../lib/timeline'
import { useVideoThumbnail } from '../lib/video-thumbnail'
import { colors, fonts } from '../theme'

export const GRID_COLUMNS = 3
export const GRID_GAP = 2

/** Edge-to-edge 3-column photo grid with date headers, one virtualized list of fixed rows. */
export function MediaGrid({
  files,
  client,
  onOpen,
  header,
  refreshing,
  onRefresh,
  bottomInset = 0,
}: {
  files: DriveFile[]
  client: PocketClient
  onOpen: (file: DriveFile) => void
  header?: ReactElement
  refreshing?: boolean
  onRefresh?: () => void
  bottomInset?: number
}) {
  const { width } = useWindowDimensions()
  const size = (width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS
  const rows = useMemo(() => buildGridRows(files, GRID_COLUMNS), [files])

  return (
    <FlashList<GridRow<DriveFile>>
      data={rows}
      keyExtractor={(row) => row.key}
      getItemType={(row) => row.type}
      ListHeaderComponent={header}
      contentContainerStyle={{ paddingBottom: bottomInset }}
      refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.ink} /> : undefined}
      renderItem={({ item }) =>
        item.type === 'header' ? (
          <Text style={styles.header} accessibilityRole="header">
            {item.title}
          </Text>
        ) : (
          <View style={[styles.row, { height: size + GRID_GAP }]}>
            {item.items.map((file) => (
              <Tile key={file.id} file={file} client={client} size={size} onOpen={onOpen} />
            ))}
          </View>
        )
      }
    />
  )
}

function Tile({ file, client, size, onOpen }: { file: DriveFile; client: PocketClient; size: number; onOpen: (file: DriveFile) => void }) {
  const video = file.mimeType.startsWith('video/')
  const preview = useVideoThumbnail(client, file.id, video)
  const source = video ? preview?.thumbnail : { uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }

  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={`Open ${file.name}`}
      onPress={() => onOpen(file)}
      style={({ pressed }) => [{ width: size, height: size, opacity: pressed ? 0.75 : 1 }, styles.tile]}
    >
      {source ? (
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} recyclingKey={file.id} cachePolicy="memory-disk" />
      ) : null}
      {video ? (
        <View style={styles.badge} pointerEvents="none">
          {preview?.duration ? <Text style={styles.badgeText}>{formatDuration(preview.duration)}</Text> : null}
          <MaterialIcons name="play-circle-outline" size={18} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  )
}

/** Grey tiles shown before the first list arrives. */
export function GridSkeleton() {
  const { width } = useWindowDimensions()
  const size = (width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS
  return (
    <View style={styles.skeleton}>
      <View style={styles.skeletonHeader} />
      {Array.from({ length: 12 }, (_, i) => (
        <View key={i} style={[styles.tile, { width: size, height: size, marginBottom: GRID_GAP }]} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  header: { fontFamily: fonts.bodyStrong, fontSize: 15, color: colors.ink, paddingHorizontal: 14, paddingTop: 18, paddingBottom: 10 },
  row: { flexDirection: 'row', gap: GRID_GAP, paddingBottom: GRID_GAP },
  tile: { backgroundColor: colors.well, overflow: 'hidden' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  badgeText: { fontFamily: fonts.bodyStrong, fontSize: 12, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
  skeleton: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  skeletonHeader: { width: 120, height: 14, borderRadius: 7, backgroundColor: colors.well, margin: 14, flexBasis: '100%', maxWidth: 120 },
})
