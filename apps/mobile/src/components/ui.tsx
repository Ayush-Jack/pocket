import { Image } from 'expo-image'
import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

const logo = require('../../assets/logo.png')

export function Logo({ size = 48 }: { size?: number }) {
  return <Image source={logo} style={{ width: size, height: size }} contentFit="contain" accessibilityIgnoresInvertColors />
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles(makeStyles)
  const { clay } = useTheme()
  return <View style={[clay.card, styles.card, style]}>{children}</View>
}

/** Logo + "Your Files. Your Space" + title, the header used on every web screen. */
export function BrandHeader({ title, right }: { title: string; right?: ReactNode }) {
  const styles = useStyles(makeStyles)
  const { text } = useTheme()
  return (
    <View style={styles.brand}>
      <Logo size={48} />
      <View style={styles.brandText}>
        <Text style={text.tagline}>Your Files. Your Space</Text>
        <Text style={text.title} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {right}
    </View>
  )
}

export function PillButton({
  label,
  onPress,
  tint,
  disabled,
  busy,
  mono,
  muted,
  style,
  accessibilityLabel,
}: {
  label: string
  onPress: () => void
  tint?: string
  disabled?: boolean
  busy?: boolean
  mono?: boolean
  muted?: boolean
  style?: StyleProp<ViewStyle>
  accessibilityLabel?: string
}) {
  const styles = useStyles(makeStyles)
  const { clay, colors } = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        clay.pill,
        styles.pill,
        { backgroundColor: tint ?? colors.clay, opacity: disabled ? 0.6 : 1 },
        pressed && !disabled ? [clay.press, styles.pressed] : null,
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={colors.ink} style={styles.spinner} /> : null}
      <Text style={[styles.pillText, mono && styles.pillMono, muted && { color: colors.muted }]}>{label}</Text>
    </Pressable>
  )
}

export function Chip({ label, tint }: { label: string; tint?: string }) {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  return (
    <View style={[clay.pill, styles.chip, { backgroundColor: tint ?? colors.field }]}>
      <Text style={text.mono}>{label}</Text>
    </View>
  )
}

export function Notice({ message }: { message: string | null | undefined }) {
  const { text } = useTheme()
  if (!message) return null
  return (
    <Text style={text.small} accessibilityRole="alert" accessibilityLiveRegion="polite">
      {message}
    </Text>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    card: { padding: 18, gap: 14 },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    brandText: { flex: 1, minWidth: 0 },
    pill: { paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'center', minHeight: 44 },
    pressed: { transform: [{ translateY: 1 }, { scale: 0.985 }] },
    pillText: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink },
    pillMono: { fontFamily: fonts.monoMedium, fontSize: 12 },
    spinner: { marginRight: 8 },
    chip: { paddingHorizontal: 12, paddingVertical: 6 },
  })
