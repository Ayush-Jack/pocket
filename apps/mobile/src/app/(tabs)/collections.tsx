import { MaterialIcons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { router } from 'expo-router'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { NAV_CLEARANCE, TabTitle } from '../../components/headers'
import type { PocketClient } from '../../lib/api'
import { folderTints } from '../../lib/folders'
import { itemCount, visibleFiles, type DriveFile, type DriveView } from '../../lib/files'
import { tap } from '../../lib/haptics'
import { useVideoThumbnail } from '../../lib/video-thumbnail'
import { usePocket } from '../../state/pocket'
import { fonts, type Theme } from '../../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../../state/theme'

const collections: { view: DriveView; label: string; icon: keyof typeof MaterialIcons.glyphMap; tint: 'lilac' | 'mint' | 'peach' | 'accent' }[] = [
  { view: 'photos', label: 'Photos', icon: 'photo', tint: 'lilac' },
  { view: 'videos', label: 'Videos', icon: 'videocam', tint: 'mint' },
  { view: 'documents', label: 'Documents', icon: 'description', tint: 'peach' },
  { view: 'all', label: 'All files', icon: 'folder', tint: 'accent' },
]

/** Photos, Videos, Documents and All files, each with a cover from its newest item, then the user's folders. */
export default function Collections() {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { client, drive, folders } = usePocket()
  const files = drive?.files ?? []

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <ScrollView contentContainerStyle={{ paddingBottom: NAV_CLEARANCE + insets.bottom }}>
        <TabTitle title="Collections" />
        <View style={styles.grid}>
          {collections.map((item) => {
            const list = visibleFiles(files, item.view)
            const cover = list.find((file) => file.mimeType.startsWith('image/') || file.mimeType.startsWith('video/'))
            return (
              <Pressable
                key={item.view}
                accessibilityRole="button"
                accessibilityLabel={`${item.label}, ${itemCount(list.length)}`}
                onPress={() => {
                  tap()
                  router.push({ pathname: '/collection/[view]', params: { view: item.view } })
                }}
                style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
              >
                <View style={[styles.cover, { backgroundColor: colors[item.tint] }]}>
                  {client && cover && item.view !== 'documents' ? (
                    <Cover file={cover} client={client} />
                  ) : (
                    <MaterialIcons name={item.icon} size={40} color={colors.ink} />
                  )}
                </View>
                <Text style={styles.label}>{item.label}</Text>
                <Text style={styles.count}>{drive ? itemCount(list.length) : '…'}</Text>
              </Pressable>
            )
          })}
        </View>
        <View style={styles.folderHead}>
          <Text style={styles.folderTitle} accessibilityRole="header">Folders</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="New folder"
            onPress={() => {
              tap()
              router.push('/folder-name')
            }}
            style={({ pressed }) => [styles.newFolder, pressed && styles.pressed]}
          >
            <MaterialIcons name="create-new-folder" size={18} color={colors.ink} />
            <Text style={styles.newFolderText}>New</Text>
          </Pressable>
        </View>
        {folders.length === 0 ? (
          <Text style={styles.folderEmpty}>No folders yet. Create one to group files; it shows up on the web too.</Text>
        ) : (
          folders.map((folder, index) => (
            <Pressable
              key={folder.id}
              accessibilityRole="button"
              accessibilityLabel={`${folder.name}, ${itemCount(folder.fileCount)}`}
              onPress={() => {
                tap()
                router.push({ pathname: '/folder/[id]', params: { id: folder.id } })
              }}
              style={({ pressed }) => [styles.folderRow, pressed && styles.pressed]}
            >
              <View style={[styles.folderIcon, { backgroundColor: folderTints[index % folderTints.length] }]}>
                <MaterialIcons name="folder" size={22} color={colors.ink} />
              </View>
              <View style={styles.folderText}>
                <Text style={styles.label} numberOfLines={1}>{folder.name}</Text>
                <Text style={styles.count}>{itemCount(folder.fileCount)}</Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
            </Pressable>
          ))
        )}
      </ScrollView>
    </View>
  )
}

function Cover({ file, client }: { file: DriveFile; client: PocketClient }) {
  const { colors } = useTheme()
  const video = file.mimeType.startsWith('video/')
  const preview = useVideoThumbnail(client, file.id, video)
  const source = video ? preview?.thumbnail : { uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }
  if (!source) return <MaterialIcons name="videocam" size={40} color={colors.ink} />
  return <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={150} />
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, rowGap: 18 },
    cell: { width: '50%', paddingHorizontal: 6 },
    pressed: { opacity: 0.75 },
    cover: { aspectRatio: 1, borderRadius: 18, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
    label: { fontFamily: fonts.bodyStrong, fontSize: 15, color: colors.ink, marginTop: 8 },
    count: { fontFamily: fonts.mono, fontSize: 11, color: colors.muted, marginTop: 2 },
    folderHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 26, paddingBottom: 6 },
    folderTitle: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
    newFolder: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: colors.accent },
    newFolderText: { fontFamily: fonts.bodyStrong, fontSize: 13, color: colors.ink },
    folderEmpty: { fontFamily: fonts.body, fontSize: 13, color: colors.muted, paddingHorizontal: 18 },
    folderRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
    folderIcon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    folderText: { flex: 1, minWidth: 0 },
  })
