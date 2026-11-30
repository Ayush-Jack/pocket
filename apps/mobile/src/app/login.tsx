import { router } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'
import { BootLoader } from '../components/boot-loader'
import { Screen } from '../components/screen'
import { BrandHeader, Card, Notice, PillButton } from '../components/ui'
import { canResetStep, promptFor, type AuthStatus } from '../lib/api'
import { sharedCount } from '../lib/share-inbox'
import { usePocket } from '../state/pocket'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

const initial: AuthStatus = { ok: true, ready: false, step: 'starting', hint: null, delivery: null, retry: false }

/** Same Telegram sign-in steps as the web login form, against the gateway's /api/auth route. */
export default function Login() {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  const { client, configError } = usePocket()
  const [status, setStatus] = useState<AuthStatus>(initial)
  const [value, setValue] = useState('')
  const [lastName, setLastName] = useState('')
  const [pending, setPending] = useState(false)
  const [resetting, setResetting] = useState(false)

  const apply = useCallback((next: AuthStatus) => {
    if (next.ready) {
      // Back to the upload screen when sign-in interrupted a share from another app.
      router.replace(sharedCount() > 0 ? '/create' : '/photos')
      return
    }
    setStatus(next)
  }, [])

  // Warm the TDLib sign-in session, then keep polling while it says "starting".
  useEffect(() => {
    if (!client || status.ready || (status.step !== 'starting' && status.step !== 'offline')) return
    let cancelled = false
    const timer = setTimeout(
      () => {
        void client.authStatus(true).then((next) => {
          if (!cancelled) apply(next)
        })
      },
      status === initial ? 0 : status.step === 'offline' ? 5000 : 1200,
    )
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [client, status, apply])

  async function submit() {
    if (!client || pending || resetting || !value.trim()) return
    setPending(true)
    const next = await client.submitAuth(status.step === 'name' ? { firstName: value, lastName } : { value })
    setPending(false)
    setValue('')
    setLastName('')
    apply(next)
  }

  async function resetToPhoneStep() {
    if (!client || pending || resetting) return
    setResetting(true)
    const next = await client.submitAuth({ reset: true })
    setResetting(false)
    setValue('')
    setLastName('')
    apply(next.ok ? next : { ...initial, step: 'phone' })
    void client.authStatus(true)
  }

  const copy = promptFor(status)
  const waiting = status.step === 'offline' || status.step === 'starting'
  const resettable = canResetStep(status.step)

  // Warm-up and retry states have nothing to type yet: show the centered loader instead of a card at the top.
  if (waiting && !configError) return <BootLoader message={copy.label} />

  return (
    <Screen>
      {resettable ? (
        <View style={styles.topRow}>
          <PillButton label={resetting ? 'Resetting…' : 'Change number'} mono tint={colors.accent} disabled={pending || resetting} onPress={() => void resetToPhoneStep()} />
        </View>
      ) : null}
      <Card>
        <BrandHeader title="Sign in" />
      </Card>
      <Card>
        <Text style={text.muted}>{configError ?? copy.label}</Text>
        {waiting || configError ? null : (
          <>
            <TextInput
              value={value}
              onChangeText={setValue}
              placeholder={copy.field}
              placeholderTextColor={colors.muted}
              secureTextEntry={status.step === 'password'}
              autoComplete={status.step === 'password' ? 'current-password' : status.step === 'phone' ? 'tel' : 'one-time-code'}
              keyboardType={status.step === 'phone' ? 'phone-pad' : status.step === 'code' || status.step === 'emailCode' ? 'number-pad' : status.step === 'email' ? 'email-address' : 'default'}
              autoCapitalize={status.step === 'name' ? 'words' : 'none'}
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              style={[clay.pill, styles.input]}
              accessibilityLabel={copy.field}
            />
            {status.step === 'name' ? (
              <TextInput
                value={lastName}
                onChangeText={setLastName}
                placeholder="Last name"
                placeholderTextColor={colors.muted}
                autoCapitalize="words"
                style={[clay.pill, styles.input]}
                accessibilityLabel="Last name"
              />
            ) : null}
            <View style={styles.actions}>
              {resettable ? (
                <PillButton label="← Use another number" muted tint={colors.field} disabled={pending || resetting} onPress={() => void resetToPhoneStep()} />
              ) : null}
              <PillButton label={pending ? 'Checking…' : 'Continue'} disabled={pending || resetting || !value.trim()} busy={pending} onPress={() => void submit()} />
            </View>
          </>
        )}
        {status.retry ? <Notice message="That was not accepted. Try again." /> : null}
        {status.message && !waiting ? <Notice message={status.message} /> : null}
      </Card>
    </Screen>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    topRow: { flexDirection: 'row', justifyContent: 'flex-end' },
    input: {
      backgroundColor: colors.accent,
      paddingHorizontal: 16,
      paddingVertical: 12,
      fontFamily: fonts.body,
      fontSize: 16,
      color: colors.ink,
      minHeight: 48,
    },
    actions: { gap: 10 },
  })
