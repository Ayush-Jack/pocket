import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { NAV_CLEARANCE, TabTitle } from '../../components/headers'
import { UploadPanel } from '../../components/upload-panel'
import { impact } from '../../lib/haptics'
import { usePocket } from '../../state/pocket'
import { type Theme } from '../../theme'
import { useStyles, useTheme, ThemeStatusBar } from '../../state/theme'

/** Upload: pick photos, videos or documents and save them to Telegram. */
export default function Create() {
  const styles = useStyles(makeStyles)
  const { text } = useTheme()
  const insets = useSafeAreaInsets()
  const { client, drive, refresh } = usePocket()

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: NAV_CLEARANCE + insets.bottom }]} keyboardShouldPersistTaps="handled">
        <TabTitle title="Create" />
        <Text style={[text.muted, styles.lead]}>Back up photos, videos and documents to your Telegram. Up to 2 GB per file.</Text>
        <View style={styles.panel}>
          {client ? (
            <UploadPanel
              client={client}
              // Shared files wait until the account has loaded, so a sign-in detour does not lose them.
              acceptShared={!!drive}
              onSaved={() => {
                impact()
                void refresh()
              }}
            />
          ) : null}
        </View>
      </ScrollView>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    content: { gap: 14 },
    lead: { paddingHorizontal: 18 },
    panel: { paddingHorizontal: 14 },
  })
