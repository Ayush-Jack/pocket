import { Redirect } from 'expo-router'
import { useEffect, useState } from 'react'
import { ActivityIndicator, StyleSheet, Text } from 'react-native'
import { Screen } from '../components/screen'
import { BrandHeader, Card } from '../components/ui'
import { usePocket } from '../state/pocket'
import { colors, text } from '../theme'

/** Decides where to start: the drive when this device is signed in, else sign-in. */
export default function Index() {
  const { client, configError } = usePocket()
  const [target, setTarget] = useState<'/photos' | '/login' | null>(null)

  useEffect(() => {
    if (!client) return
    let cancelled = false
    void client.authStatus().then((status) => {
      if (!cancelled) setTarget(status.ready ? '/photos' : '/login')
    })
    return () => {
      cancelled = true
    }
  }, [client])

  if (target) return <Redirect href={target} />

  return (
    <Screen>
      <Card>
        <BrandHeader title="Pocket" />
        {configError ? (
          <Text style={text.muted} accessibilityRole="alert">
            {configError}
          </Text>
        ) : (
          <ActivityIndicator color={colors.ink} style={styles.spinner} />
        )}
      </Card>
    </Screen>
  )
}

const styles = StyleSheet.create({ spinner: { alignSelf: 'flex-start' } })
