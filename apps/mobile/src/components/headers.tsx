import { MaterialIcons } from '@expo/vector-icons'
import { router } from 'expo-router'
import type { ReactNode } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'
import { Logo } from './ui'

/** Space the floating tab nav covers; tab lists add it (plus the bottom inset) as padding. */
export const NAV_CLEARANCE = 96

/** Round icon button with a pressed state, used in every header. */
export function IconButton({
  name,
  label,
  onPress,
  color,
  size = 24,
}: {
  name: keyof typeof MaterialIcons.glyphMap
  label: string
  onPress: () => void
  color?: string
  size?: number
}) {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.icon, pressed && styles.iconPressed]}
    >
      <MaterialIcons name={name} size={size} color={color ?? colors.ink} />
    </Pressable>
  )
}

/** Photos top bar: logo + status on the left, upload and account on the right. */
export function HomeBar({ status, avatar, onUpload, onAccount }: { status: string; avatar: ReactNode; onUpload: () => void; onAccount: () => void }) {
  const styles = useStyles(makeStyles)
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.home, { paddingTop: insets.top + 6 }]}>
      <Logo size={30} />
      <View style={styles.homeText}>
        <Text style={styles.brand}>Pocket</Text>
        <Text style={styles.status} numberOfLines={1}>
          {status}
        </Text>
      </View>
      <IconButton name="add" label="Upload" onPress={onUpload} size={28} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Account and settings"
        onPress={onAccount}
        hitSlop={6}
        style={({ pressed }) => [styles.avatar, pressed && styles.avatarPressed]}
      >
        {avatar}
      </Pressable>
    </View>
  )
}

/** Back arrow + title, for pushed screens. */
export function SubHeader({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles(makeStyles)
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.sub, { paddingTop: insets.top + 4 }]}>
      <IconButton name="arrow-back" label="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/photos'))} />
      <Text style={styles.subTitle} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      {right}
    </View>
  )
}

/** Large page title used by tab screens without the home bar. */
export function TabTitle({ title }: { title: string }) {
  const styles = useStyles(makeStyles)
  const insets = useSafeAreaInsets()
  return (
    <Text style={[styles.tabTitle, { paddingTop: insets.top + 14 }]} accessibilityRole="header">
      {title}
    </Text>
  )
}

const makeStyles = ({ colors, shadow }: Theme) =>
  StyleSheet.create({
    icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    iconPressed: { backgroundColor: shadow.scrim },
    home: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 6, backgroundColor: colors.clay },
    homeText: { flex: 1, minWidth: 0 },
    brand: { fontFamily: fonts.displayStrong, fontSize: 21, color: colors.ink },
    status: { fontFamily: fonts.mono, fontSize: 11, color: colors.muted },
    avatar: { marginLeft: 2 },
    avatarPressed: { opacity: 0.7 },
    sub: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6, paddingBottom: 4, backgroundColor: colors.clay },
    subTitle: { flex: 1, fontFamily: fonts.display, fontSize: 20, color: colors.ink },
    tabTitle: { fontFamily: fonts.display, fontSize: 28, color: colors.ink, paddingHorizontal: 18, paddingBottom: 10 },
  })
