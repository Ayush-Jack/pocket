import { router } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { Screen } from '../components/screen'
import { Card, Logo, PillButton } from '../components/ui'
import { usePocket } from '../state/pocket'
import { colors, fonts, text } from '../theme'

/** Mirrors the web Settings page: Telegram user, folder, Log out, Back to Pocket. */
export default function Settings() {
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
    <Screen>
      <View style={styles.title}>
        <Logo size={44} />
        <Text style={text.title} accessibilityRole="header">
          Settings
        </Text>
      </View>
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
      <PillButton label="Developer" tint={colors.lilac} onPress={() => router.push('/developer')} style={styles.fit} />
      <PillButton label="Back to Pocket" tint={colors.accent} onPress={() => (router.canGoBack() ? router.back() : router.replace('/photos'))} style={styles.fit} />
    </Screen>
  )
}

const styles = StyleSheet.create({
  title: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mono: { fontFamily: fonts.mono, fontSize: 18, color: colors.ink },
  display: { fontFamily: fonts.display, fontSize: 19, color: colors.ink },
  fit: { alignSelf: 'flex-start' },
})
