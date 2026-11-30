import { StyleSheet } from 'react-native'

export type ThemeName = 'light' | 'dark'

/** Tokens copied from apps/web/src/app/globals.css (:root). */
export const lightColors = {
  ink: '#3e4a5c',
  muted: '#6d7b8c',
  field: '#e7eef6',
  clay: '#f6f8fc',
  accent: '#d9e0ff',
  lilac: '#e7e4f8',
  mint: '#ddefe8',
  peach: '#f8e6dc',
  well: '#e4ecf5',
}

export type Palette = typeof lightColors

/** Dark clay, copied from globals.css (:root[data-theme="dark"]). Keep the two identical. */
export const darkColors: Palette = {
  ink: '#e3e9f2',
  muted: '#9aa8ba',
  field: '#161b24',
  clay: '#1f2632',
  accent: '#2f3a5c',
  lilac: '#352f4f',
  mint: '#213a33',
  peach: '#45302a',
  well: '#1a2029',
}

/** Shadow colours behind the clay surfaces (web: --shadow-*, --highlight, --press-*). */
const lightShadows = {
  dark: 'rgba(178, 194, 214, 0.55)',
  light: 'rgba(255, 255, 255, 0.95)',
  highlight: 'rgba(255, 255, 255, 0.85)',
  pressDark: 'rgba(178, 194, 214, 0.45)',
  pressLight: 'rgba(255, 255, 255, 0.85)',
  /** Pressed icon buttons and other faint overlays. */
  scrim: 'rgba(62, 74, 92, 0.1)',
}
const darkShadows: typeof lightShadows = {
  dark: 'rgba(5, 8, 13, 0.62)',
  light: 'rgba(56, 68, 88, 0.32)',
  highlight: 'rgba(255, 255, 255, 0.05)',
  pressDark: 'rgba(5, 8, 13, 0.55)',
  pressLight: 'rgba(56, 68, 88, 0.3)',
  scrim: 'rgba(227, 233, 242, 0.1)',
}

/** Same families as the web (next/font): Fraunces, Plus Jakarta Sans, JetBrains Mono. */
export const fonts = {
  display: 'Fraunces_500Medium',
  displayStrong: 'Fraunces_600SemiBold',
  body: 'PlusJakartaSans_400Regular',
  bodyMedium: 'PlusJakartaSans_500Medium',
  bodyStrong: 'PlusJakartaSans_600SemiBold',
  mono: 'JetBrainsMono_400Regular',
  monoMedium: 'JetBrainsMono_500Medium',
}

function buildTheme(name: ThemeName, colors: Palette, shadow: typeof lightShadows) {
  /** The web `.clay`, `.clay-pill`, `.clay-press` and `.clay-well-sm` surfaces. */
  const clay = StyleSheet.create({
    card: {
      backgroundColor: colors.clay,
      borderRadius: 28,
      boxShadow: `-8px -8px 16px ${shadow.light}, 10px 10px 20px ${shadow.dark}, inset 2px 2px 6px ${shadow.highlight}`,
    },
    pill: {
      borderRadius: 999,
      flexDirection: 'row',
      alignItems: 'center',
      boxShadow: `-4px -4px 8px ${shadow.light}, 4px 4px 10px ${shadow.dark}, inset 1px 1px 2px ${shadow.highlight}`,
    },
    press: {
      boxShadow: `inset 4px 4px 8px ${shadow.pressDark}, inset -3px -3px 8px ${shadow.pressLight}`,
    },
    well: {
      backgroundColor: colors.well,
      borderRadius: 20,
      boxShadow: `inset 5px 6px 12px ${shadow.pressDark}, inset -5px -5px 12px ${shadow.pressLight}`,
    },
  })
  const text = StyleSheet.create({
    body: { fontFamily: fonts.body, color: colors.ink, fontSize: 15 },
    muted: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 22 },
    small: { fontFamily: fonts.body, color: colors.muted, fontSize: 13 },
    mono: { fontFamily: fonts.mono, color: colors.muted, fontSize: 12 },
    tagline: { fontFamily: fonts.mono, color: colors.muted, fontSize: 11 },
    title: { fontFamily: fonts.display, color: colors.ink, fontSize: 28 },
    heading: { fontFamily: fonts.display, color: colors.ink, fontSize: 20 },
  })
  return { name, dark: name === 'dark', colors, shadow, clay, text }
}

export const themes = {
  light: buildTheme('light', lightColors, lightShadows),
  dark: buildTheme('dark', darkColors, darkShadows),
}

export type Theme = typeof themes.light
