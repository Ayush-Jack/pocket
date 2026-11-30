import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'
import { Logo } from './ui'

/**
 * Centered pulsing logo for app open, sign-in warm-up and the first list load.
 * Same logo and background as the native splash, so the hand-off is seamless.
 */
export function BootLoader({ message, background }: { message?: string; background?: string }) {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  const pulse = useSharedValue(0)

  useEffect(() => {
    pulse.set(withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true))
  }, [pulse])

  const logoStyle = useAnimatedStyle(() => ({
    opacity: 0.55 + pulse.value * 0.45,
    transform: [{ scale: 0.94 + pulse.value * 0.08 }],
  }))

  return (
    <View style={[styles.root, { backgroundColor: background ?? colors.field }]} accessibilityRole="progressbar" accessibilityLabel={message ?? 'Loading'}>
      <Animated.View style={logoStyle}>
        <Logo size={96} />
      </Animated.View>
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, padding: 24 },
    message: { fontFamily: fonts.mono, fontSize: 12, color: colors.muted, textAlign: 'center' },
  })
