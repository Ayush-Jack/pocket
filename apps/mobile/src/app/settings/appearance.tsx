import { MaterialIcons } from '@expo/vector-icons'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { SubHeader } from '../../components/headers'
import { Screen } from '../../components/screen'
import { tap } from '../../lib/haptics'
import { ThemeStatusBar, useSetTheme, useStyles, useTheme } from '../../state/theme'
import { darkColors, fonts, lightColors, type Palette, type Theme, type ThemeName } from '../../theme'

const options: { name: ThemeName; label: string; hint: string; palette: Palette }[] = [
  { name: 'light', label: 'Light', hint: 'Soft clay on pale blue', palette: lightColors },
  { name: 'dark', label: 'Dark', hint: 'Easy on the eyes at night', palette: darkColors },
]

/** Light / Dark, saved on this phone. The web has its own setting (with System). */
export default function AppearanceSettings() {
  const styles = useStyles(makeStyles)
  const theme = useTheme()
  const setTheme = useSetTheme()

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="Appearance" />
      <Screen edges={['left', 'right']}>
        <Text style={theme.text.muted}>Saved on this phone. Pocket on the web has its own setting.</Text>
        <View style={styles.options} accessibilityRole="radiogroup">
          {options.map((option) => {
            const selected = theme.name === option.name
            return (
              <Pressable
                key={option.name}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={`${option.label} theme`}
                onPress={() => {
                  tap()
                  setTheme(option.name)
                }}
                style={({ pressed }) => [theme.clay.card, styles.option, selected && styles.selected, pressed && theme.clay.press]}
              >
                <View style={[styles.preview, { backgroundColor: option.palette.field }]}>
                  <View style={[styles.previewCard, { backgroundColor: option.palette.clay }]} />
                  <View style={[styles.previewDot, { backgroundColor: option.palette.ink }]} />
                </View>
                <View style={styles.optionText}>
                  <Text style={styles.label}>{option.label}</Text>
                  <Text style={theme.text.small}>{option.hint}</Text>
                </View>
                <MaterialIcons
                  name={selected ? 'radio-button-checked' : 'radio-button-unchecked'}
                  size={22}
                  color={selected ? theme.colors.ink : theme.colors.muted}
                />
              </Pressable>
            )
          })}
        </View>
      </Screen>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.field },
    options: { gap: 14 },
    option: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12 },
    selected: { borderWidth: 2, borderColor: colors.accent },
    preview: { width: 86, height: 64, borderRadius: 18, padding: 10, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
    previewCard: { flex: 1, height: 30, borderRadius: 12 },
    previewDot: { width: 14, height: 14, borderRadius: 7 },
    optionText: { flex: 1, gap: 2 },
    label: { fontFamily: fonts.bodyStrong, fontSize: 16, color: colors.ink },
  })
