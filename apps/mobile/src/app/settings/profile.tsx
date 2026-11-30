import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import Animated, { ZoomIn } from 'react-native-reanimated'
import { SubHeader } from '../../components/headers'
import { ProfileAvatar } from '../../components/profile-avatar'
import { Screen } from '../../components/screen'
import { Card, Notice, PillButton } from '../../components/ui'
import { SIGNED_OUT_MESSAGE, parseProfileResult, type Profile, type Result } from '../../lib/api'
import { impact, tap } from '../../lib/haptics'
import { AVATAR_EMOJIS, MAX_DISPLAY_NAME, PHOTO_TYPES, cleanDisplayName, photoProblem } from '../../lib/profile'
import { usePocket } from '../../state/pocket'
import { ThemeStatusBar, useStyles, useTheme } from '../../state/theme'
import { fonts, type Theme } from '../../theme'

/** Display name and avatar (photo, emoji, or initials). Synced with the web through the gateway. */
export default function ProfileSettings() {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  const { client, profile, refresh, setProfile } = usePocket()
  const [name, setName] = useState(profile ? (profile.displayName ?? profile.telegramName) : '')
  const [customEmoji, setCustomEmoji] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!profile) void refresh()
  }, [profile, refresh])

  // Fill the field once the profile arrives (opened before the first load finished).
  const [filledFor, setFilledFor] = useState(profile?.telegramName ?? null)
  if (profile && filledFor === null) {
    setFilledFor(profile.telegramName)
    setName(profile.displayName ?? profile.telegramName)
  }

  async function run(action: () => Promise<Result<Profile>>, done: string) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const result = await action()
    setBusy(false)
    if (result.ok && result.data) {
      impact()
      setProfile(result.data)
      setMessage(done)
    } else {
      setMessage(result.message ?? 'Try again.')
    }
  }

  async function choosePhoto() {
    if (!client || busy) return
    // expo-document-picker is already in the app, so photos work without a new native module.
    const picked = await DocumentPicker.getDocumentAsync({ type: PHOTO_TYPES, copyToCacheDirectory: true, multiple: false })
    const asset = picked.canceled ? null : picked.assets[0]
    if (!asset) return
    const problem = photoProblem(asset.mimeType, asset.size)
    if (problem) {
      setMessage(problem)
      return
    }
    const request = client.avatarUploadRequest(asset.mimeType ?? 'image/jpeg')
    await run(async () => {
      try {
        const response = await new File(asset.uri).upload(request.url, { headers: request.headers, httpMethod: 'PUT' })
        if (await client.noteResponse(response.status, response.body)) return { ok: false, message: SIGNED_OUT_MESSAGE }
        return parseProfileResult(response.status, response.body)
      } catch {
        return { ok: false, message: 'The photo was not saved.' }
      }
    }, 'Photo updated.')
  }

  if (!profile || !client) {
    return (
      <View style={styles.root}>
        <ThemeStatusBar />
        <SubHeader title="Profile" />
        <Screen edges={['left', 'right']}>
          <Card>
            <Text style={text.muted}>Loading your profile…</Text>
          </Card>
        </Screen>
      </View>
    )
  }

  const clean = cleanDisplayName(name)
  const changed = (clean ?? profile.telegramName) !== (profile.displayName ?? profile.telegramName)

  return (
    <View style={styles.root}>
      <ThemeStatusBar />
      <SubHeader title="Profile" />
      <Screen edges={['left', 'right']}>
        <Card style={styles.hero}>
          <Animated.View key={`${profile.avatar}-${profile.avatarVersion}`} entering={ZoomIn.springify().damping(14)}>
            <ProfileAvatar size={112} />
          </Animated.View>
          <Text style={styles.name}>{profile.name}</Text>
          {profile.displayName ? <Text style={text.small}>Telegram name: {profile.telegramName}</Text> : null}
        </Card>

        <Card>
          <Text style={styles.label}>Display name</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            maxLength={MAX_DISPLAY_NAME}
            placeholder={profile.telegramName}
            placeholderTextColor={colors.muted}
            returnKeyType="done"
            autoComplete="nickname"
            accessibilityLabel="Display name"
            onSubmitEditing={() => changed && void run(() => client.updateProfile({ displayName: clean }), 'Name saved.')}
            style={[clay.well, styles.input]}
          />
          <View style={styles.actions}>
            <PillButton
              label="Save name"
              tint={colors.accent}
              disabled={busy || !changed}
              onPress={() => void run(() => client.updateProfile({ displayName: clean }), clean ? 'Name saved.' : 'Using your Telegram name.')}
            />
            {profile.displayName ? (
              <PillButton
                label="Use Telegram name"
                disabled={busy}
                onPress={() => {
                  setName(profile.telegramName)
                  void run(() => client.updateProfile({ displayName: null }), 'Using your Telegram name.')
                }}
              />
            ) : null}
          </View>
        </Card>

        <Card>
          <Text style={styles.label}>Avatar</Text>
          <View style={styles.actions}>
            <PillButton label="Choose photo" tint={colors.mint} disabled={busy} onPress={() => void choosePhoto()} />
            <PillButton
              label="Use initials"
              tint={colors.peach}
              disabled={busy || profile.avatar === 'initials'}
              onPress={() => void run(() => client.clearAvatar(), 'Back to your initials.')}
            />
          </View>
          <Text style={text.small}>Photos are cropped to a square and shrunk to 256 px.</Text>
          <Text style={text.small}>Or pick an emoji</Text>
          <View style={[clay.well, styles.grid]}>
            {AVATAR_EMOJIS.map((emoji) => {
              const selected = profile.avatar === 'emoji' && profile.avatarEmoji === emoji
              return (
                <Pressable
                  key={emoji}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${emoji} as avatar`}
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => {
                    tap()
                    void run(() => client.updateProfile({ avatarEmoji: emoji }), 'Avatar updated.')
                  }}
                  style={({ pressed }) => [styles.emoji, selected && styles.emojiSelected, pressed && styles.emojiPressed]}
                >
                  <Text style={styles.emojiText}>{emoji}</Text>
                </Pressable>
              )
            })}
          </View>
          <View style={styles.custom}>
            <TextInput
              value={customEmoji}
              onChangeText={setCustomEmoji}
              maxLength={16}
              placeholder="🙂"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Any other emoji"
              style={[clay.well, styles.customInput]}
            />
            <PillButton
              label="Use emoji"
              tint={colors.lilac}
              disabled={busy || !customEmoji.trim()}
              onPress={() => void run(() => client.updateProfile({ avatarEmoji: customEmoji.trim() }), 'Avatar updated.')}
            />
          </View>
        </Card>
        <Notice message={busy ? 'Saving…' : message} />
      </Screen>
    </View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.field },
    hero: { alignItems: 'center', gap: 10, paddingVertical: 24 },
    name: { fontFamily: fonts.display, fontSize: 24, color: colors.ink },
    label: { fontFamily: fonts.bodyStrong, fontSize: 15, color: colors.ink },
    input: { paddingHorizontal: 16, paddingVertical: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', padding: 6 },
    emoji: { width: '12.5%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 14 },
    emojiSelected: { backgroundColor: colors.accent },
    emojiPressed: { transform: [{ scale: 1.15 }] },
    emojiText: { fontSize: 24 },
    custom: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    customInput: { width: 72, paddingVertical: 10, textAlign: 'center', fontSize: 22, color: colors.ink },
  })
