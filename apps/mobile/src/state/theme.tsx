import * as SecureStore from 'expo-secure-store'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Platform, StyleSheet } from 'react-native'
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated'
import { themes, type Theme, type ThemeName } from '../theme'

const STORAGE_KEY = 'pocket_theme'

/**
 * Stored per device. SecureStore is already in the app and has a synchronous read, so the saved
 * theme applies on the very first render (no light flash). Not a secret.
 */
function loadTheme(): ThemeName {
  try {
    const value = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) : SecureStore.getItem(STORAGE_KEY)
    return value === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}

function saveTheme(name: ThemeName): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, name)
    else SecureStore.setItem(STORAGE_KEY, name)
  } catch {
    // Not saved: the choice still applies until the app restarts.
  }
}

interface ThemeState {
  theme: Theme
  setTheme: (name: ThemeName) => void
}

const ThemeContext = createContext<ThemeState>({ theme: themes.light, setTheme: () => undefined })

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [name, setName] = useState<ThemeName>(loadTheme)
  // The background the app had before the last switch; a fading cover in that colour makes the change soft.
  const [cover, setCover] = useState<{ id: number; color: string } | null>(null)
  const reducedMotion = useReducedMotion()
  const theme = themes[name]

  useEffect(() => {
    // Root view behind every screen, so transitions and the keyboard never flash the other colour.
    void SystemUI.setBackgroundColorAsync(theme.colors.field).catch(() => undefined)
  }, [theme])

  const setTheme = useCallback(
    (next: ThemeName) => {
      if (next === name) return
      saveTheme(next)
      if (!reducedMotion) setCover({ id: Date.now(), color: themes[name].colors.field })
      setName(next)
    },
    [name, reducedMotion],
  )

  const clearCover = useCallback(() => setCover(null), [])
  const value = useMemo(() => ({ theme, setTheme }), [theme, setTheme])

  return (
    <ThemeContext.Provider value={value}>
      {children}
      {cover ? <ThemeCover key={cover.id} color={cover.color} onDone={clearCover} /> : null}
    </ThemeContext.Provider>
  )
}

/** Full-screen layer in the previous background colour that fades out over the new theme. */
function ThemeCover({ color, onDone }: { color: string; onDone: () => void }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.set(withTiming(0, { duration: 420 }))
    const timer = setTimeout(onDone, 460)
    return () => clearTimeout(timer)
  }, [opacity, onDone])
  const style = useAnimatedStyle(() => ({ opacity: opacity.value }))
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: color }, style]} />
}

export function useTheme(): Theme {
  return useContext(ThemeContext).theme
}

export function useSetTheme(): (name: ThemeName) => void {
  return useContext(ThemeContext).setTheme
}

/** Styles that depend on the theme, rebuilt only when the theme changes. */
export function useStyles<T>(factory: (theme: Theme) => T): T {
  const theme = useTheme()
  return useMemo(() => factory(theme), [factory, theme])
}

/** Status bar icons that stay readable on the current theme (dark icons on light, light on dark). */
export function ThemeStatusBar() {
  return <StatusBar style={useTheme().dark ? 'light' : 'dark'} />
}
