import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { BootLoader } from '../components/boot-loader'
import { sharedCount } from '../lib/share-inbox'
import { usePocket } from '../state/pocket'
import { colors, text } from '../theme'

/** Decides where to start: the drive when this device is signed in, else sign-in. */
export default function Index() {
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

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: colors.field },
})
