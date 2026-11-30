import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { BootLoader } from '../components/boot-loader'
import { sharedCount } from '../lib/share-inbox'
import { usePocket } from '../state/pocket'
import { type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

/** Decides where to start: the drive when this device is signed in, else sign-in. */
export default function Index() {
  const styles = useStyles(makeStyles)
  const { text } = useTheme()
  const { client, configError } = usePocket()
  const [target, setTarget] = useState<'/photos' | '/create' | '/login' | null>(null)

  useEffect(() => {
    if (!client) return
    let cancelled = false
    void client.authStatus().then((status) => {
      if (!cancelled) setTarget(status.ready ? (sharedCount() > 0 ? '/create' : '/photos') : '/login')
    })
    return () => {
      cancelled = true
    }
  }, [client])

  if (target) return <Redirect href={target} />

  if (configError) {
    return (
      <View style={styles.center}>
        <Text style={text.muted} accessibilityRole="alert">
          {configError}
        </Text>
      </View>
    )
  }

  return <BootLoader />
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.field },
  })
