import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { SubHeader } from '../components/headers'
import { Notice, PillButton } from '../components/ui'
import { MAX_FOLDER_NAME, cleanFolderName } from '../lib/folders'
import { impact } from '../lib/haptics'
import { usePocket } from '../state/pocket'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../state/theme'

/** Name a new folder, or rename one when `id` is given. */
export default function FolderName() {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  const params = useLocalSearchParams<{ id?: string; name?: string }>()
  const { client, refresh } = usePocket()
  const [name, setName] = useState(params.name ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const renaming = !!params.id
  const clean = cleanFolderName(name)

  async function save() {
    if (!client || !clean || busy) return
    setBusy(true)
    setMessage(null)
    const result = params.id ? await client.renameFolder(params.id, clean) : await client.createFolder(clean)
    setBusy(false)
    if (!result.ok || !result.data) {
      setMessage(result.message ?? 'Try again.')
      return
    }
    impact()
    await refresh()
    if (params.id) router.back()
    else router.replace({ pathname: '/folder/[id]', params: { id: result.data.id } })
  }

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title={renaming ? 'Rename folder' : 'New folder'} />
      <View style={styles.body}>
        <Text style={text.muted}>Folders sync with Pocket on the web. Files stay in your Telegram Saved Messages.</Text>
        <TextInput
          autoFocus
          value={name}
          onChangeText={setName}
          maxLength={MAX_FOLDER_NAME}
          placeholder="Folder name"
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          onSubmitEditing={() => void save()}
          accessibilityLabel="Folder name"
          style={[clay.well, styles.input]}
        />
        <Text style={[text.mono, styles.count]}>{`${name.trim().length}/${MAX_FOLDER_NAME}`}</Text>
        <PillButton label={renaming ? 'Save' : 'Create folder'} tint={colors.accent} busy={busy} disabled={!clean || busy} onPress={() => void save()} />
        <Notice message={message} />
      </View>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    body: { padding: 18, gap: 12 },
    input: { paddingHorizontal: 16, paddingVertical: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
    count: { alignSelf: 'flex-end', marginTop: -6 },
  })
