import { MaterialIcons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { TabList, TabSlot, TabTrigger, Tabs, type TabTriggerSlotProps } from 'expo-router/ui'
import { useEffect } from 'react'
import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { tap } from '../../lib/haptics'
import { usePocket } from '../../state/pocket'
import { fonts, type Theme } from '../../theme'
import { useStyles, useTheme } from '../../state/theme'

const ITEM_WIDTH = 86
const PILL_PADDING = 5
const PILL_WIDTH = ITEM_WIDTH * 3 + PILL_PADDING * 2
const PILL_HEIGHT = 62
const FAB_SIZE = 58
const NAV_GAP = 10

/** Photos / Collections / Create in a floating pill, with search as its own round button. */
export default function TabsLayout() {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { width } = useWindowDimensions()
  const bottom = insets.bottom + 12
  const left = Math.max(8, (width - PILL_WIDTH - NAV_GAP - FAB_SIZE) / 2)
  const { client, driveError, refresh } = usePocket()

  useEffect(() => {
    void refresh()
  }, [refresh])

  useEffect(() => {
    // Signed out elsewhere (web logout, revoked device): go back to sign-in.
    if (!driveError || !client) return
    void client.authStatus().then((status) => {
      if (!status.ready && status.step !== 'starting') router.replace('/login')
    })
  }, [driveError, client])

  return (
    <Tabs style={styles.root}>
      <TabSlot />
      {/* TabList must be a direct child of Tabs so expo-router can read its triggers. */}
      <TabList style={[styles.pill, { bottom, left }]}>
        <TabTrigger name="photos" href="/photos" asChild>
          <NavItem icon="photo-library" label="Photos" />
        </TabTrigger>
        <TabTrigger name="collections" href="/collections" asChild>
          <NavItem icon="collections-bookmark" label="Collections" />
        </TabTrigger>
        <TabTrigger name="create" href="/create" asChild>
          <NavItem icon="add-circle-outline" label="Create" />
        </TabTrigger>
      </TabList>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Search"
        onPress={() => {
          tap()
          router.push('/search')
        }}
        style={({ pressed }) => [styles.fab, { bottom: bottom + (PILL_HEIGHT - FAB_SIZE) / 2, left: left + PILL_WIDTH + NAV_GAP }, pressed && styles.pressed]}
      >
        <MaterialIcons name="search" size={26} color={colors.ink} />
      </Pressable>
    </Tabs>
  )
}

type NavItemProps = Omit<TabTriggerSlotProps, 'ref'> & { icon: keyof typeof MaterialIcons.glyphMap; label: string }

// TabTrigger asChild passes the press handler and focus state; the ref (React 19 prop) rides along in props.
function NavItem({ icon, label, isFocused, onPress, ...props }: NavItemProps) {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: !!isFocused }}
      onPress={(event) => {
        if (!isFocused) tap()
        onPress?.(event)
      }}
      style={({ pressed }) => [styles.item, isFocused && styles.itemFocused, pressed && styles.pressed]}
    >
      <MaterialIcons name={icon} size={22} color={isFocused ? colors.ink : colors.muted} />
      <Text style={[styles.label, isFocused && styles.labelFocused]}>{label}</Text>
    </Pressable>
  )
}

const makeStyles = ({ colors, dark }: Theme) => {
  const shadow = dark ? '0px 4px 16px rgba(0, 0, 0, 0.45)' : '0px 4px 14px rgba(62, 74, 92, 0.22)'
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.clay },
    pill: {
      position: 'absolute',
      flexDirection: 'row',
      width: PILL_WIDTH,
      height: PILL_HEIGHT,
      padding: PILL_PADDING,
      backgroundColor: colors.clay,
      borderRadius: 999,
      boxShadow: shadow,
    },
    item: { width: ITEM_WIDTH, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
    itemFocused: { backgroundColor: colors.accent },
    pressed: { opacity: 0.7 },
    label: { fontFamily: fonts.bodyMedium, fontSize: 11, color: colors.muted, marginTop: 1 },
    labelFocused: { fontFamily: fonts.bodyStrong, color: colors.ink },
    fab: { position: 'absolute', width: FAB_SIZE, height: FAB_SIZE, borderRadius: FAB_SIZE / 2, backgroundColor: colors.clay, alignItems: 'center', justifyContent: 'center', boxShadow: shadow },
  })
}
