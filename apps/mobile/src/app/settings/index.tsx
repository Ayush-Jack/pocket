import { MaterialIcons } from '@expo/vector-icons'
import { router, type Href } from 'expo-router'
import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SubHeader } from '../../components/headers'
import { ProfileAvatar } from '../../components/profile-avatar'
import { Screen } from '../../components/screen'
import { Card } from '../../components/ui'
import { usePocket } from '../../state/pocket'
import { ThemeStatusBar, useStyles, useTheme } from '../../state/theme'
import { fonts, type Theme } from '../../theme'

type Tint = 'lilac' | 'mint' | 'peach' | 'field'

const sections: { href: Href; label: string; hint: string; icon: keyof typeof MaterialIcons.glyphMap; tint: Tint }[] = [
  { href: '/settings/appearance', label: 'Appearance', hint: 'Light or dark', icon: 'dark-mode', tint: 'lilac' },
  { href: '/settings/account', label: 'Account & storage', hint: 'Telegram account, folder, sign out', icon: 'cloud-queue', tint: 'mint' },
  { href: '/settings/about', label: 'About', hint: 'How Pocket stores your files', icon: 'info-outline', tint: 'peach' },
  { href: '/developer', label: 'Developer', hint: 'Who built Pocket', icon: 'code', tint: 'field' },
]

/** Settings overview: profile card, then one row per category (same groups as the web). */
export default function Settings() {
  const styles = useStyles(makeStyles)
  const { colors, text } = useTheme()
  const { drive, profile, refresh } = usePocket()

  useEffect(() => {
    if (!drive) void refresh()
  }, [drive, refresh])

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="Settings" />
      <Screen edges={['left', 'right']}>
        <Pressable accessibilityRole="button" accessibilityLabel="Profile: edit your name and avatar" onPress={() => router.push('/settings/profile')}>
          {({ pressed }) => (
            <Card style={[styles.profile, pressed && styles.pressed]}>
              <ProfileAvatar size={60} />
              <View style={styles.grow}>
                <Text style={styles.name} numberOfLines={1}>
                  {profile?.name ?? 'Your profile'}
                </Text>
                <Text style={text.small}>Edit your name and avatar</Text>
              </View>
              <MaterialIcons name="chevron-right" size={24} color={colors.muted} />
            </Card>
          )}
        </Pressable>
        <Card style={styles.list}>
          {sections.map((section) => (
            <Pressable
              key={section.label}
              accessibilityRole="button"
              accessibilityLabel={`${section.label}: ${section.hint}`}
              onPress={() => router.push(section.href)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
            >
              <View style={[styles.icon, { backgroundColor: colors[section.tint] }]}>
                <MaterialIcons name={section.icon} size={20} color={colors.ink} />
              </View>
              <View style={styles.grow}>
                <Text style={styles.rowLabel}>{section.label}</Text>
                <Text style={text.small}>{section.hint}</Text>
              </View>
              <MaterialIcons name="chevron-right" size={22} color={colors.muted} />
            </Pressable>
          ))}
        </Card>
      </Screen>
    </View>
  )
}

const makeStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.field },
    profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    pressed: { transform: [{ scale: 0.99 }], opacity: 0.9 },
    grow: { flex: 1, minWidth: 0, gap: 2 },
    name: { fontFamily: fonts.display, fontSize: 22, color: colors.ink },
    list: { padding: 6, gap: 2 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 10, paddingVertical: 12, borderRadius: 20, minHeight: 60 },
    rowPressed: { backgroundColor: shadow.scrim },
    icon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
    rowLabel: { fontFamily: fonts.bodyStrong, fontSize: 15, color: colors.ink },
  })
