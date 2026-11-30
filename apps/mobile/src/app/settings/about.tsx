import Constants from 'expo-constants'
import { router } from 'expo-router'
import * as Updates from 'expo-updates'
import { StyleSheet, Text, View } from 'react-native'
import { SubHeader } from '../../components/headers'
import { Screen } from '../../components/screen'
import { Card, PillButton } from '../../components/ui'
import { ThemeStatusBar, useStyles, useTheme } from '../../state/theme'
import type { Theme } from '../../theme'

export default function AboutSettings() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const version = Constants.expoConfig?.version ?? '—'
  const update = Updates.updateId ? Updates.updateId.slice(0, 8) : 'Built in'

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="About" />
      <Screen edges={['left', 'right']}>
        <Card>
          <Text style={text.heading}>Pocket</Text>
          <Text style={text.muted}>
            Your files stay in your own Telegram Saved Messages. Pocket keeps only the list of files, your folders and your profile, so you can browse them here and on the web.
          </Text>
        </Card>
        <Card>
          <View style={styles.line}>
            <Text style={text.small}>App version</Text>
            <Text style={text.mono}>{version}</Text>
          </View>
          <View style={styles.line}>
            <Text style={text.small}>Update</Text>
            <Text style={text.mono}>{update}</Text>
          </View>
        </Card>
        <PillButton label="Developer" tint={colors.lilac} onPress={() => router.push('/developer')} style={styles.fit} />
      </Screen>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.field },
    line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    fit: { alignSelf: 'flex-start' },
  })
