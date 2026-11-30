import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { SubHeader } from '../../components/headers'
import { Screen } from '../../components/screen'
import { Card, PillButton } from '../../components/ui'
import { usePocket } from '../../state/pocket'
import { ThemeStatusBar, useStyles, useTheme } from '../../state/theme'
import { fonts, type Theme } from '../../theme'

/** Telegram user, folder, Log out (moved here from the old single Settings page). */
export default function AccountSettings() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const { drive, driveError, refresh, signOut } = usePocket()
  const [pending, setPending] = useState(false)

  useEffect(() => {
    if (!drive) void refresh()
  }, [drive, refresh])

  async function logOut() {
    setPending(true)
    await signOut()
    router.replace('/login')
  }

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="Account & storage" />
      <Screen edges={['left', 'right']}>
        <Text style={text.muted}>This phone is connected to the account signed in on Pocket.</Text>
        {drive ? (
          <>
            <Card>
              <Text style={text.small}>Telegram user</Text>
              <Text style={styles.mono} selectable>
                {drive.account.telegramUserId}
              </Text>
            </Card>
            <Card>
              <Text style={text.small}>Folder</Text>
              <Text style={styles.display}>{drive.account.folderName}</Text>
              <Text style={text.small}>Files are stored in your Telegram Saved Messages.</Text>
            </Card>
          </>
        ) : (
          <Card>
            <Text style={text.muted} accessibilityRole="alert">
              {driveError ?? 'Loading account…'}
            </Text>
          </Card>
        )}
        <PillButton label={pending ? 'Signing out…' : 'Log out'} tint={colors.peach} disabled={pending} busy={pending} onPress={() => void logOut()} />
      </Screen>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.field },
    mono: { fontFamily: fonts.mono, fontSize: 18, color: colors.ink },
    display: { fontFamily: fonts.display, fontSize: 19, color: colors.ink },
  })
