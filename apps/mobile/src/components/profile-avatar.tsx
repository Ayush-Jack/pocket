import { Image } from 'expo-image'
import { StyleSheet, Text, View } from 'react-native'
import { usePocket } from '../state/pocket'
import { useStyles, useTheme } from '../state/theme'
import { fonts, type Theme } from '../theme'

/**
 * The signed-in user's avatar: photo, emoji, or initials on the accent tint (same as the web).
 * Before the profile loads (or on an older gateway) it shows the first letter of the account.
 */
export function ProfileAvatar({ size }: { size: number }) {
  const styles = useStyles(makeStyles)
  const { clay } = useTheme()
  const { client, drive, profile } = usePocket()
  const circle = [clay.pill, styles.circle, { width: size, height: size, borderRadius: size / 2 }]

  if (profile?.avatar === 'image' && client) {
    return (
      <View style={circle}>
        <Image
          source={{ uri: client.avatarUrl(profile.avatarVersion), headers: client.authHeaders() }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={200}
          cachePolicy="memory-disk"
          accessibilityIgnoresInvertColors
        />
      </View>
    )
  }
  if (profile?.avatar === 'emoji' && profile.avatarEmoji) {
    return (
      <View style={circle}>
        <Text style={{ fontSize: size * 0.55, lineHeight: size * 0.75 }}>{profile.avatarEmoji}</Text>
      </View>
    )
  }
  const initials = profile?.initials ?? (drive?.account.folderName.trim()[0] ?? 'P').toUpperCase()
  return (
    <View style={circle}>
      <Text style={[styles.initials, { fontSize: size * (initials.length > 1 ? 0.36 : 0.44) }]}>{initials}</Text>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    circle: { backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    initials: { fontFamily: fonts.display, color: colors.ink },
  })
