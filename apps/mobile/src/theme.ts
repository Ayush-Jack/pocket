import { StyleSheet } from 'react-native'

/** Tokens copied from apps/web/src/app/globals.css (:root). */
export const colors = {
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

/** The web `.clay`, `.clay-pill`, `.clay-press` and `.clay-well-sm` surfaces. */
export const clay = StyleSheet.create({
  card: {
    backgroundColor: colors.clay,
    borderRadius: 28,
    boxShadow:
      '-8px -8px 16px rgba(255, 255, 255, 0.95), 10px 10px 20px rgba(178, 194, 214, 0.55), inset 2px 2px 6px rgba(255, 255, 255, 0.85)',
  },
  pill: {
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    boxShadow:
      '-4px -4px 8px rgba(255, 255, 255, 0.95), 4px 4px 10px rgba(178, 194, 214, 0.55), inset 1px 1px 2px rgba(255, 255, 255, 0.9)',
  },
  press: {
    boxShadow: 'inset 4px 4px 8px rgba(178, 194, 214, 0.45), inset -3px -3px 8px rgba(255, 255, 255, 0.85)',
  },
  well: {
    backgroundColor: colors.well,
    borderRadius: 20,
    boxShadow: 'inset 5px 6px 12px rgba(178, 194, 214, 0.58), inset -5px -5px 12px rgba(255, 255, 255, 0.9)',
  },
})

export const text = StyleSheet.create({
  body: { fontFamily: fonts.body, color: colors.ink, fontSize: 15 },
  muted: { fontFamily: fonts.body, color: colors.muted, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.body, color: colors.muted, fontSize: 13 },
  mono: { fontFamily: fonts.mono, color: colors.muted, fontSize: 12 },
  tagline: { fontFamily: fonts.mono, color: colors.muted, fontSize: 11 },
  title: { fontFamily: fonts.display, color: colors.ink, fontSize: 28 },
  heading: { fontFamily: fonts.display, color: colors.ink, fontSize: 20 },
})
