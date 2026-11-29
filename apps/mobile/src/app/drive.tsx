import { router, useLocalSearchParams } from 'expo-router'
import { useEffect, useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { FileCard, MediaTile } from '../components/file-items'
import { Screen } from '../components/screen'
import { UploadPanel } from '../components/upload-panel'
import { BrandHeader, Card, Chip, PillButton } from '../components/ui'
import { isMedia, itemCount, toView, views, visibleFiles, type DriveView } from '../lib/files'
import { usePocket } from '../state/pocket'
import { useFileActions } from '../state/use-file-actions'
import { clay, colors, fonts, text } from '../theme'

const tints: Record<DriveView, string> = {
  all: colors.accent,
  photos: colors.lilac,
  videos: colors.mint,
  documents: colors.peach,
}

/** All files / Photos / Videos / Documents, same filters and layout order as the web board. */
export default function Drive() {
  const params = useLocalSearchParams<{ view?: string }>()
  const view = toView(params.view)
  const { client, drive, driveError, loadingDrive, refresh } = usePocket()
  const actions = useFileActions()
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    // Signed out elsewhere (web logout, revoked session): go back to sign-in.
    if (!driveError || !client) return
    void client.authStatus().then((status) => {
      if (!status.ready && status.step !== 'starting') router.replace('/login')
    })
  }, [driveError, client])

  const files = drive?.files ?? []
  const visible = visibleFiles(files, view)
  const media = view === 'documents' ? [] : visible.filter((file) => isMedia(file.mimeType))
  const documents = visible.filter((file) => !isMedia(file.mimeType))
  const title = views.find((item) => item.id === view)?.label ?? 'All files'

  function setView(next: DriveView) {
    router.setParams({ view: next === 'all' ? undefined : next })
  }

  return (
    <Screen refreshing={loadingDrive} onRefresh={() => void refresh()}>
      <Card>
        <BrandHeader
          title={title}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={menuOpen ? 'Close menu' : 'Open menu'}
              accessibilityState={{ expanded: menuOpen }}
              onPress={() => setMenuOpen((open) => !open)}
              style={[clay.press, styles.menuButton]}
            >
              <View style={styles.bar} />
              <View style={styles.bar} />
              <View style={styles.bar} />
            </Pressable>
          }
        />
        {menuOpen ? (
          <View style={styles.menu}>
            <PillButton label="Developer" tint={colors.lilac} onPress={() => router.push('/developer')} />
            <PillButton label="Settings" tint={colors.accent} onPress={() => router.push('/settings')} />
          </View>
        ) : null}
        <View style={styles.countRow}>
          <Chip label={itemCount(visible.length)} />
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.views} accessibilityLabel="Filter files by kind">
          {views.map((item) => {
            const current = item.id === view
            return (
              <Pressable
                key={item.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: current }}
                onPress={() => setView(item.id)}
                style={[clay.pill, styles.viewPill, { backgroundColor: current ? tints[item.id] : colors.field }]}
              >
                <Text style={[styles.viewText, current && styles.viewTextCurrent]}>{item.label}</Text>
              </Pressable>
            )
          })}
        </ScrollView>
        {client ? <UploadPanel client={client} onSaved={() => void refresh()} /> : null}
      </Card>

      {driveError && !drive ? (
        <Card>
          <Text style={text.muted} accessibilityRole="alert">
            {driveError}
          </Text>
        </Card>
      ) : null}

      {drive && visible.length === 0 ? (
        <Card>
          <Text style={text.muted}>Nothing is in this view yet. Upload a file to keep it in your account.</Text>
        </Card>
      ) : null}

      {client && media.length > 0 ? (
        <View style={styles.grid}>
          {media.map((file) => (
            <View key={file.id} style={styles.gridCell}>
              <MediaTile file={file} client={client} onOpen={() => router.push({ pathname: '/file/[id]', params: { id: file.id, view } })} />
            </View>
          ))}
        </View>
      ) : null}

      {documents.length > 0 ? (
        <View style={styles.docs}>
          {view === 'all' && media.length > 0 ? <Text style={text.heading}>Documents</Text> : null}
          {documents.map((file) => (
            <FileCard
              key={file.id}
              file={file}
              view={view}
              busy={actions.busyFor(file.id)}
              message={actions.messageFor(file.id)}
              onDownload={() => void actions.download(file)}
              onDelete={() => void actions.remove(file)}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  menuButton: { width: 44, height: 44, borderRadius: 16, backgroundColor: colors.clay, alignItems: 'center', justifyContent: 'center', gap: 5 },
  bar: { width: 20, height: 2, borderRadius: 2, backgroundColor: colors.ink },
  menu: { gap: 8 },
  countRow: { flexDirection: 'row' },
  views: { gap: 8, paddingVertical: 4, paddingHorizontal: 2 },
  viewPill: { paddingHorizontal: 14, paddingVertical: 9 },
  viewText: { fontFamily: fonts.mono, fontSize: 12, color: colors.muted },
  viewTextCurrent: { fontFamily: fonts.monoMedium, color: colors.ink },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  gridCell: { width: '50%', padding: 6 },
  docs: { gap: 14 },
})
