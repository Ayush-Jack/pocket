import { MaterialIcons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SubHeader } from '../components/headers'
import { Notice, PillButton } from '../components/ui'
import { folderTints } from '../lib/folders'
import { impact, tap } from '../lib/haptics'
import { usePocket } from '../state/pocket'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../state/theme'

/** Pick where one file goes: a folder, or back to My Drive. */
export default function Move() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const params = useLocalSearchParams<{ id: string }>()
  const insets = useSafeAreaInsets()
  const { client, drive, folders, refresh } = usePocket()
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const file = drive?.files.find((item) => item.id === params.id)
  const rootId = drive?.account.folderId ?? null

  async function moveTo(folderId: string | null) {
    if (!client || !file || busy) return
    tap()
    setBusy(folderId ?? 'root')
    setMessage(null)
    const result = await client.moveFiles([file.id], folderId)
    setBusy(null)
    if (!result.ok) {
      setMessage(result.message ?? 'The file was not moved.')
      return
    }
    impact()
    await refresh()
    router.back()
  }

  const current = file?.folderId ?? rootId
  const rows = [{ id: null as string | null, name: 'My Drive (no folder)', tint: colors.field }, ...folders.map((folder, i) => ({ id: folder.id as string | null, name: folder.name, tint: folderTints[i % folderTints.length] }))]

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="Move to folder" />
      <ScrollView contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + 24 }]}>
        <Text style={text.muted} numberOfLines={2}>{file ? file.name : 'This file is no longer here.'}</Text>
        {rows.map((row) => {
          const here = (row.id ?? rootId) === current
          return (
            <Pressable
              key={row.id ?? 'root'}
              accessibilityRole="button"
              accessibilityLabel={`Move to ${row.name}`}
              accessibilityState={{ selected: here, disabled: here || !file }}
              disabled={here || !file || !!busy}
              onPress={() => void moveTo(row.id)}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <View style={[styles.icon, { backgroundColor: row.tint }]}>
                <MaterialIcons name={row.id ? 'folder' : 'cloud-queue'} size={22} color={colors.ink} />
              </View>
              <Text style={styles.name} numberOfLines={1}>{row.name}</Text>
              {here ? <Text style={text.mono}>Here</Text> : busy === (row.id ?? 'root') ? <Text style={text.mono}>Moving…</Text> : null}
            </Pressable>
          )
        })}
        {folders.length === 0 ? <Text style={text.small}>No folders yet.</Text> : null}
        <PillButton label="New folder" tint={colors.accent} onPress={() => router.push('/folder-name')} />
        <Notice message={message} />
      </ScrollView>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    body: { padding: 18, gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
    pressed: { opacity: 0.7 },
    icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
    name: { flex: 1, fontFamily: fonts.bodyMedium, fontSize: 15, color: colors.ink },
  })
