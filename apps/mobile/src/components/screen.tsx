import type { ReactNode } from 'react'
import { RefreshControl, ScrollView, StyleSheet } from 'react-native'
import { SafeAreaView, type Edge } from 'react-native-safe-area-context'
import { type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

export function Screen({
  children,
  refreshing,
  onRefresh,
  edges = ['top', 'left', 'right'],
}: {
  children: ReactNode
  refreshing?: boolean
  onRefresh?: () => void
  /** Drop 'top' when a SubHeader above already pads for the status bar. */
  edges?: Edge[]
}) {
  const styles = useStyles(makeStyles)
  const { colors } = useTheme()
  return (
    <SafeAreaView style={styles.safe} edges={edges}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.ink} /> : undefined}
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.field },
    content: { padding: 14, paddingBottom: 40, gap: 18, width: '100%', maxWidth: 720, alignSelf: 'center' },
  })
