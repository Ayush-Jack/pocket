import { MaterialIcons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { FileList } from '../components/file-list'
import { IconButton } from '../components/headers'
import { visibleFiles } from '../lib/files'
import { matchesQuery } from '../lib/navigation'
import { usePocket } from '../state/pocket'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../state/theme'

/** Filter every file by name. */
export default function Search() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const insets = useSafeAreaInsets()
  const { client, drive } = usePocket()
  const [q, setQ] = useState('')
  const results = q.trim() ? visibleFiles(drive?.files ?? [], 'all').filter((file) => matchesQuery(file, q)) : []

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <View style={[styles.bar, { paddingTop: insets.top + 6 }]}>
        <IconButton name="arrow-back" label="Back" onPress={() => router.back()} />
        <View style={styles.field}>
          <MaterialIcons name="search" size={20} color={colors.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search your Pocket"
            placeholderTextColor={colors.muted}
            autoFocus
            returnKeyType="search"
            style={styles.input}
            accessibilityLabel="Search files by name"
          />
          {q ? <IconButton name="close" label="Clear search" size={20} onPress={() => setQ('')} /> : null}
        </View>
      </View>
      {client ? (
        <FileList
          files={results}
          client={client}
          view="all"
          q={q}
          bottomInset={insets.bottom + 16}
          empty={<Text style={[text.muted, styles.message]}>{q.trim() ? 'No files match that name.' : 'Type a file name.'}</Text>}
        />
      ) : null}
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    bar: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingBottom: 8 },
    field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.field, borderRadius: 999, paddingLeft: 14, minHeight: 46 },
    input: { flex: 1, fontFamily: fonts.body, fontSize: 16, color: colors.ink, paddingVertical: 10 },
    message: { padding: 24, textAlign: 'center' },
  })
