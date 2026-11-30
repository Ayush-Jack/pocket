import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { MaterialIcons } from '@expo/vector-icons'
import { useEffect, useState } from 'react'
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeInDown,
  FadeOutLeft,
  LinearTransition,
  ZoomIn,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'
import { SIGNED_OUT_MESSAGE, type PocketClient } from '../lib/api'
import { fileExt, formatSize, nextProgress, splitBySize, type PickedFile } from '../lib/files'
import { tap } from '../lib/haptics'
import { subscribeShared, takeShared } from '../lib/share-inbox'
import { uploadPicked } from '../lib/transfer'
import { fonts, type Palette, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'
import { Chip, Notice, PillButton } from './ui'

type QueuedStatus = 'queued' | 'saving' | 'saved' | 'failed'

interface Queued extends PickedFile {
  key: string
  status: QueuedStatus
  /** Bytes sent to the gateway, 0..1. At 1 the server is still forwarding to Telegram. */
  progress: number
}

function sizeOf(asset: DocumentPicker.DocumentPickerAsset): number {
  if (typeof asset.size === 'number') return asset.size
  try {
    return new File(asset.uri).size ?? 0
  } catch {
    return 0
  }
}

function tintFor(mimeType: string | undefined, colors: Palette): string {
  if (mimeType?.startsWith('image/')) return colors.lilac
  if (mimeType?.startsWith('video/')) return colors.mint
  if (mimeType?.startsWith('audio/')) return colors.accent
  return colors.peach
}

function statusLabel(item: Queued): string {
  if (item.status === 'saving') return item.progress < 1 ? `Uploading ${Math.round(item.progress * 100)}%` : 'Saving to Telegram…'
  if (item.status === 'saved') return 'Saved'
  if (item.status === 'failed') return 'Not saved — tap Upload to retry'
  return 'Ready'
}

function warn(message: string) {
  if (Platform.OS === 'web') globalThis.alert?.(message)
  else Alert.alert('Too large', message)
}

/**
 * Multi-file upload with the same 2 GB pre-check and one-by-one saving as the web form.
 * With `acceptShared`, files shared from other apps (share inbox) are added to the queue.
 * With `folderId`, saved files are filed into that folder.
 */
export function UploadPanel({
  client,
  onSaved,
  acceptShared,
  folderId = null,
}: {
  client: PocketClient
  onSaved: () => void
  acceptShared: boolean
  folderId?: string | null
}) {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  const [chosen, setChosen] = useState<Queued[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' })
    if (result.canceled) return
    tap()
    add(
      result.assets.map((asset) => ({
        uri: asset.uri,
        name: asset.name,
        size: sizeOf(asset),
        mimeType: asset.mimeType,
      })),
    )
  }

  function add(picked: PickedFile[]) {
    const { allowed, tooBig } = splitBySize(picked)
    if (tooBig.length > 0) {
      warn(`These files are larger than 2 GB and were not added:\n${tooBig.map((f) => `${f.name} (${formatSize(f.size)})`).join('\n')}`)
    }
    setChosen((current) => {
      const keys = new Set(current.map((item) => item.key))
      const added = allowed
        .map((file) => ({ ...file, key: `${file.name}:${file.size}:${file.uri}`, status: 'queued' as const, progress: 0 }))
        .filter((item) => !keys.has(item.key))
      return [...current.filter((item) => item.status !== 'saved'), ...added]
    })
    setMessage(null)
  }

  useEffect(() => {
    if (!acceptShared) return
    const drain = () => {
      const files = takeShared()
      if (files.length) add(files)
    }
    drain()
    return subscribeShared(drain)
  }, [acceptShared])

  async function upload() {
    const pending = chosen.filter((item) => item.status !== 'saved')
    if (busy || pending.length === 0) return
    setBusy(true)
    const update = (key: string, patch: Partial<Queued>) =>
      setChosen((current) => current.map((item) => (item.key === key ? { ...item, ...patch } : item)))
    const setStatus = (key: string, status: QueuedStatus) => update(key, { status })
    const send = (item: Queued) => {
      let last = 0
      update(item.key, { status: 'saving', progress: 0 })
      return uploadPicked(client, item, (sent, total) => {
        const next = nextProgress(last, sent, total)
        if (next === null) return
        last = next
        update(item.key, { progress: next })
      }, folderId)
    }
    let saved = 0
    const failed: string[] = []
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index]
      setMessage(`Saving ${item.name} (${index + 1} of ${pending.length})…`)
      let result = await send(item)
      if (!result.ok && result.message !== 'This file is larger than 2 GB.' && result.message !== SIGNED_OUT_MESSAGE) {
        await new Promise((resolve) => setTimeout(resolve, 900))
        result = await send(item)
      }
      if (result.ok) {
        saved += 1
        setStatus(item.key, 'saved')
      } else {
        failed.push(item.name)
        setStatus(item.key, 'failed')
        // The app returns to sign-in; the rest of the queue would fail the same way.
        if (result.message === SIGNED_OUT_MESSAGE) break
      }
      if (index < pending.length - 1) await new Promise((resolve) => setTimeout(resolve, 350))
    }
    setBusy(false)
    setMessage(
      failed.length === 0
        ? saved === 1
          ? 'Saved in your account.'
          : `Saved ${saved} files in your account.`
        : `Saved ${saved} of ${pending.length}. ${failed.join(', ')} was not saved — tap Upload to retry.`,
    )
    if (saved > 0) onSaved()
  }

  const queued = chosen.filter((item) => item.status !== 'saved')
  const total = queued.reduce((sum, item) => sum + item.size, 0)

  return (
    <View style={[clay.well, styles.well]}>
      <Picker idle={queued.length === 0} busy={busy} onPress={() => void pick()} />

      {queued.length > 0 ? (
        <View style={styles.queue}>
          <Animated.View layout={LinearTransition} style={styles.row}>
            <Chip label={queued.length === 1 ? '1 file' : `${queued.length} files`} tint={colors.accent} />
            <Text style={text.mono}>{formatSize(total)} total</Text>
          </Animated.View>
          {chosen.map((item) => (
            <QueueItem
              key={item.key}
              item={item}
              busy={busy}
              onRemove={() => {
                tap()
                setChosen((current) => current.filter((entry) => entry.key !== item.key))
              }}
            />
          ))}
          <Animated.View layout={LinearTransition} style={styles.row}>
            <PillButton label="Clear" mono muted disabled={busy} onPress={() => setChosen([])} />
            <PillButton
              label={busy ? 'Uploading…' : queued.length === 1 ? 'Upload file' : `Upload ${queued.length} files`}
              tint={colors.accent}
              busy={busy}
              disabled={busy}
              onPress={() => void upload()}
              style={styles.grow}
            />
          </Animated.View>
        </View>
      ) : null}
      <Notice message={message} />
    </View>
  )
}

/** "Choose files" area: the + gently breathes while the queue is empty and springs on press. */
function Picker({ idle, busy, onPress }: { idle: boolean; busy: boolean; onPress: () => void }) {
  const styles = useStyles(makeStyles)
  const { clay, text } = useTheme()
  const press = useSharedValue(1)
  const breathe = useSharedValue(0)

  useEffect(() => {
    breathe.set(idle ? withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true) : withTiming(0))
  }, [idle, breathe])

  const rowStyle = useAnimatedStyle(() => ({ transform: [{ scale: press.value }] }))
  const plusStyle = useAnimatedStyle(() => ({ transform: [{ scale: 1 + breathe.value * 0.08 }, { rotate: `${breathe.value * 90}deg` }] }))

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Choose files"
      onPress={onPress}
      onPressIn={() => press.set(withSpring(0.97))}
      onPressOut={() => press.set(withSpring(1))}
      disabled={busy}
    >
      <Animated.View style={[styles.pickRow, rowStyle]}>
        <Animated.View style={[clay.pill, styles.plus, plusStyle]}>
          <Text style={styles.plusText}>+</Text>
        </Animated.View>
        <View style={styles.pickText}>
          <Text style={styles.pickTitle}>Choose files</Text>
          <Text style={text.mono}>Photos, videos, and documents · Up to 2 GB per file</Text>
        </View>
      </Animated.View>
    </Pressable>
  )
}

/** One queued file: slides in, shows an animated progress bar while sending, a check when saved. */
function QueueItem({ item, busy, onRemove }: { item: Queued; busy: boolean; onRemove: () => void }) {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  const progress = useSharedValue(item.progress)
  const pulse = useSharedValue(1)
  const forwarding = item.status === 'saving' && item.progress >= 1

  useEffect(() => {
    progress.set(withTiming(item.progress, { duration: 250 }))
  }, [item.progress, progress])

  // Bytes are all sent but the server is still saving to Telegram: pulse the full bar.
  useEffect(() => {
    pulse.set(forwarding ? withRepeat(withTiming(0.45, { duration: 700 }), -1, true) : withTiming(1))
  }, [forwarding, pulse])

  const barStyle = useAnimatedStyle(() => ({ width: `${progress.value * 100}%`, opacity: pulse.value }))
  const saved = item.status === 'saved'

  return (
    <Animated.View entering={FadeInDown.springify().damping(16)} exiting={FadeOutLeft.duration(200)} layout={LinearTransition} style={[clay.card, styles.item]}>
      {saved ? (
        <Animated.View entering={ZoomIn.springify().damping(12)} style={[clay.pill, styles.badge, styles.check]}>
          <MaterialIcons name="check" size={22} color={colors.ink} />
        </Animated.View>
      ) : (
        <View style={[clay.pill, styles.badge, { backgroundColor: tintFor(item.mimeType, colors) }]}>
          <Text style={styles.badgeText}>{fileExt(item.name)}</Text>
        </View>
      )}
      <View style={styles.itemText}>
        <Text style={styles.itemName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={text.mono}>
          {formatSize(item.size)} · {statusLabel(item)}
        </Text>
        {item.status === 'saving' ? (
          <View style={styles.track}>
            <Animated.View style={[styles.bar, barStyle]} />
          </View>
        ) : null}
      </View>
      {item.status === 'saving' || saved ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Remove ${item.name}`}
          hitSlop={10}
          disabled={busy}
          onPress={onRemove}
          style={[clay.press, styles.remove]}
        >
          <Text style={text.mono}>×</Text>
        </Pressable>
      )}
    </Animated.View>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    well: { padding: 14, gap: 12 },
    pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    plus: { width: 44, height: 44, borderRadius: 16, justifyContent: 'center', backgroundColor: colors.accent },
    plusText: { fontFamily: fonts.monoMedium, fontSize: 22, color: colors.ink },
    pickText: { flex: 1, gap: 2 },
    pickTitle: { fontFamily: fonts.display, fontSize: 17, color: colors.ink },
    queue: { gap: 10 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
    item: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10 },
    badge: { width: 40, height: 40, borderRadius: 14, justifyContent: 'center' },
    badgeText: { fontFamily: fonts.monoMedium, fontSize: 9, color: colors.ink, letterSpacing: 1 },
    itemText: { flex: 1, minWidth: 0, gap: 2 },
    itemName: { fontFamily: fonts.bodyMedium, fontSize: 14, color: colors.ink },
    remove: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field },
    grow: { flexGrow: 1 },
    check: { backgroundColor: colors.mint, alignItems: 'center' },
    track: { height: 4, borderRadius: 2, backgroundColor: colors.field, overflow: 'hidden', marginTop: 4 },
    bar: { height: 4, borderRadius: 2, backgroundColor: colors.ink },
  })
