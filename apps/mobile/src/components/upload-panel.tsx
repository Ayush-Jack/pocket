import * as DocumentPicker from 'expo-document-picker'
import { File } from 'expo-file-system'
import { useState } from 'react'
import { Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { SIGNED_OUT_MESSAGE, type PocketClient } from '../lib/api'
import { fileExt, formatSize, splitBySize, type PickedFile } from '../lib/files'
import { uploadPicked } from '../lib/transfer'
import { clay, colors, fonts, text } from '../theme'
import { Chip, Notice, PillButton } from './ui'

type QueuedStatus = 'queued' | 'saving' | 'saved' | 'failed'

interface Queued extends PickedFile {
  key: string
  status: QueuedStatus
}

function sizeOf(asset: DocumentPicker.DocumentPickerAsset): number {
  if (typeof asset.size === 'number') return asset.size
  try {
    return new File(asset.uri).size ?? 0
  } catch {
    return 0
  }
}

function tintFor(mimeType: string | undefined): string {
  if (mimeType?.startsWith('image/')) return colors.lilac
  if (mimeType?.startsWith('video/')) return colors.mint
  if (mimeType?.startsWith('audio/')) return colors.accent
  return colors.peach
}

function statusLabel(item: Queued): string {
  if (item.status === 'saving') return 'Uploading to Telegram…'
  if (item.status === 'saved') return 'Saved'
  if (item.status === 'failed') return 'Not saved — tap Upload to retry'
  return 'Ready'
}

function warn(message: string) {
  if (Platform.OS === 'web') globalThis.alert?.(message)
  else Alert.alert('Too large', message)
}

/** Multi-file upload with the same 2 GB pre-check and one-by-one saving as the web form. */
export function UploadPanel({ client, onSaved }: { client: PocketClient; onSaved: () => void }) {
  const [chosen, setChosen] = useState<Queued[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: '*/*' })
    if (result.canceled) return
    const picked: PickedFile[] = result.assets.map((asset) => ({
      uri: asset.uri,
      name: asset.name,
      size: sizeOf(asset),
      mimeType: asset.mimeType,
    }))
    const { allowed, tooBig } = splitBySize(picked)
    if (tooBig.length > 0) {
      warn(`These files are larger than 2 GB and were not added:\n${tooBig.map((f) => `${f.name} (${formatSize(f.size)})`).join('\n')}`)
    }
    setChosen((current) => {
      const keys = new Set(current.map((item) => item.key))
      const added = allowed
        .map((file) => ({ ...file, key: `${file.name}:${file.size}:${file.uri}`, status: 'queued' as const }))
        .filter((item) => !keys.has(item.key))
      return [...current.filter((item) => item.status !== 'saved'), ...added]
    })
    setMessage(null)
  }

  async function upload() {
    const pending = chosen.filter((item) => item.status !== 'saved')
    if (busy || pending.length === 0) return
    setBusy(true)
    const setStatus = (key: string, status: QueuedStatus) =>
      setChosen((current) => current.map((item) => (item.key === key ? { ...item, status } : item)))
    let saved = 0
    const failed: string[] = []
    for (let index = 0; index < pending.length; index += 1) {
      const item = pending[index]
      setStatus(item.key, 'saving')
      setMessage(`Saving ${item.name} (${index + 1} of ${pending.length})…`)
      let result = await uploadPicked(client, item)
      if (!result.ok && result.message !== 'This file is larger than 2 GB.' && result.message !== SIGNED_OUT_MESSAGE) {
        await new Promise((resolve) => setTimeout(resolve, 900))
        result = await uploadPicked(client, item)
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
      <Pressable accessibilityRole="button" accessibilityLabel="Choose files" onPress={() => void pick()} disabled={busy} style={styles.pickRow}>
        <View style={[clay.pill, styles.plus]}>
          <Text style={styles.plusText}>+</Text>
        </View>
        <View style={styles.pickText}>
          <Text style={styles.pickTitle}>Choose files</Text>
          <Text style={text.mono}>Photos, videos, and documents · Up to 2 GB per file</Text>
        </View>
      </Pressable>

      {queued.length > 0 ? (
        <View style={styles.queue}>
          <View style={styles.row}>
            <Chip label={queued.length === 1 ? '1 file' : `${queued.length} files`} tint={colors.accent} />
            <Text style={text.mono}>{formatSize(total)} total</Text>
          </View>
          {chosen.map((item) => (
            <View key={item.key} style={[clay.card, styles.item]}>
              <View style={[clay.pill, styles.badge, { backgroundColor: tintFor(item.mimeType) }]}>
                <Text style={styles.badgeText}>{fileExt(item.name)}</Text>
              </View>
              <View style={styles.itemText}>
                <Text style={styles.itemName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={text.mono}>
                  {formatSize(item.size)} · {statusLabel(item)}
                </Text>
              </View>
              {item.status === 'saving' ? null : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.name}`}
                  hitSlop={10}
                  disabled={busy}
                  onPress={() => setChosen((current) => current.filter((entry) => entry.key !== item.key))}
                  style={[clay.press, styles.remove]}
                >
                  <Text style={text.mono}>×</Text>
                </Pressable>
              )}
            </View>
          ))}
          <View style={styles.row}>
            <PillButton label="Clear" mono muted disabled={busy} onPress={() => setChosen([])} />
            <PillButton
              label={busy ? 'Uploading…' : queued.length === 1 ? 'Upload file' : `Upload ${queued.length} files`}
              tint={colors.accent}
              busy={busy}
              disabled={busy}
              onPress={() => void upload()}
              style={styles.grow}
            />
          </View>
        </View>
      ) : null}
      <Notice message={message} />
    </View>
  )
}

const styles = StyleSheet.create({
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
})
