import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Alert, Platform, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FileList } from '../../components/file-list'
import { IconButton, SubHeader } from '../../components/headers'
import { UploadPanel } from '../../components/upload-panel'
import { Notice, PillButton } from '../../components/ui'
import { filesInFolder } from '../../lib/folders'
import { impact } from '../../lib/haptics'
import { usePocket } from '../../state/pocket'
import { type Theme } from '../../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../../state/theme'

function confirmFolderDelete(name: string, count: number): Promise<boolean> {
  const note = `${count > 0 ? `Its ${count === 1 ? 'file moves' : `${count} files move`} back to My Drive. ` : ''}Nothing is deleted from Telegram.`
  if (Platform.OS === 'web') return Promise.resolve(globalThis.confirm?.(`Delete ${name}? ${note}`) ?? true)
  return new Promise((resolve) => {
    Alert.alert(`Delete “${name}”?`, note, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: 'Delete', style: 'destructive', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) })
  })
}

/** One folder: its files, upload straight into it, rename and delete. */
export default function FolderScreen() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const { id } = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const { client, drive, folders, loadingDrive, refresh } = usePocket()
  const [uploading, setUploading] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const folder = folders.find((item) => item.id === id)
  const files = filesInFolder(drive?.files ?? [], id)

  async function remove() {
    if (!client || !folder) return
    if (!(await confirmFolderDelete(folder.name, files.length))) return
    const result = await client.deleteFolder(folder.id)
    if (!result.ok) {
      setMessage(result.message ?? 'The folder was not deleted.')
      return
    }
    impact()
    await refresh()
    if (router.canGoBack()) router.back()
    else router.replace('/collections')
  }

  if (!folder) {
    return (
      <View style={styles.root}>
        <SubHeader title="Folder" />
        <Text style={[text.muted, styles.message]}>{loadingDrive ? 'Loading…' : 'This folder is no longer here.'}</Text>
      </View>
    )
  }

  const header = (
    <View style={styles.header}>
      <Text style={text.mono}>{files.length === 1 ? '1 file' : `${files.length} files`} · synced with the web</Text>
      {uploading && client ? (
        <UploadPanel
          client={client}
          // Shared files keep going to the Create tab; this panel only takes picked files.
          acceptShared={false}
          folderId={folder.id}
          onSaved={() => {
            impact()
            void refresh()
          }}
        />
      ) : (
        <PillButton label={`Upload to ${folder.name}`} tint={colors.accent} onPress={() => setUploading(true)} />
      )}
      <Notice message={message} />
    </View>
  )

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader
        title={folder.name}
        right={
          <>
            <IconButton name="edit" label="Rename folder" onPress={() => router.push({ pathname: '/folder-name', params: { id: folder.id, name: folder.name } })} />
            <IconButton name="delete-outline" label="Delete folder" onPress={() => void remove()} />
          </>
        }
      />
      {client ? (
        <FileList
          files={files}
          client={client}
          view="all"
          header={header}
          empty={<Text style={[text.muted, styles.message]}>Empty. Upload here, or use “Move to folder” on any file.</Text>}
          refreshing={loadingDrive}
          onRefresh={() => void refresh()}
          bottomInset={insets.bottom + 16}
        />
      ) : null}
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    header: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 12, gap: 12 },
    message: { padding: 24, textAlign: 'center' },
  })
