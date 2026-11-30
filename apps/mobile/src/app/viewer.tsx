import { MaterialIcons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import { useVideoPlayer, VideoView } from 'expo-video'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Alert, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions, type ListViewToken } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { scheduleOnRN } from 'react-native-worklets'
import { ZoomableImage } from '../components/zoomable-image'
import type { PocketClient } from '../lib/api'
import { fileExt, formatSize, isMedia, toView, visibleFiles, type DriveFile } from '../lib/files'
import { tap } from '../lib/haptics'
import { matchesQuery } from '../lib/navigation'
import { dateTime } from '../lib/timeline'
import { useVideoThumbnail } from '../lib/video-thumbnail'
import { usePocket } from '../state/pocket'
import { useFileActions } from '../state/use-file-actions'
import { fonts, type Theme } from '../theme'
import { useStyles } from '../state/theme'

const STRIP_SIZE = 46
const STRIP_GAP = 4
const DISMISS_DISTANCE = 120

function close() {
  if (router.canGoBack()) router.back()
  else router.replace('/photos')
}

/** Full-screen pager: swipe sideways for neighbours, pinch/double-tap to zoom, swipe down to close. */
export default function Viewer() {
  const styles = useStyles(makeStyles)
  const params = useLocalSearchParams<{ id: string; view?: string; q?: string }>()
  const view = toView(params.view)
  const { client, drive } = usePocket()
  const actions = useFileActions()
  const { width, height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const media = useMemo(
    () => visibleFiles(drive?.files ?? [], view).filter((file) => isMedia(file.mimeType) && matchesQuery(file, params.q)),
    [drive, view, params.q],
  )
  const [currentId, setCurrentId] = useState(params.id)
  const [initialIndex] = useState(() => Math.max(0, media.findIndex((file) => file.id === params.id)))
  const [chrome, setChrome] = useState(true)
  const [zoomed, setZoomed] = useState(false)
  const pager = useRef<FlatList<DriveFile>>(null)
  const strip = useRef<FlatList<DriveFile>>(null)
  const index = media.findIndex((file) => file.id === currentId)
  const file = index >= 0 ? media[index] : undefined

  // FlatList needs a callback that never changes identity.
  const [onViewable] = useState(() => ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems[0]
    const item = first?.item as DriveFile | undefined
    if (!item) return
    setCurrentId(item.id)
    setZoomed(false)
    if (first.index != null) strip.current?.scrollToIndex({ index: first.index, viewPosition: 0.5, animated: true })
  })

  const jump = useCallback(
    (to: number) => {
      tap()
      pager.current?.scrollToIndex({ index: to, animated: false })
    },
    [pager],
  )

  // Swipe down to close; disabled while a photo is zoomed so panning moves the photo.
  const drag = useSharedValue(0)
  const dismiss = Gesture.Pan()
    .enabled(!zoomed)
    .activeOffsetY(24)
    .failOffsetX([-24, 24])
    .onUpdate((event) => {
      drag.value = Math.max(0, event.translationY)
    })
    .onEnd((event) => {
      if (event.translationY > DISMISS_DISTANCE || event.velocityY > 1000) scheduleOnRN(close)
      else drag.value = withTiming(0)
    })
  const pageStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: drag.value }, { scale: interpolate(drag.value, [0, height], [1, 0.8], 'clamp') }],
  }))
  const backdrop = useAnimatedStyle(() => ({ opacity: interpolate(drag.value, [0, DISMISS_DISTANCE * 2], [1, 0.3], 'clamp') }))

  if (!client || !file) {
    return (
      <View style={[styles.root, styles.center]}>
        <StatusBar style="light" />
        <Text style={styles.missing}>That item could not be found.</Text>
        <Pressable accessibilityRole="button" onPress={close} style={styles.missingButton}>
          <Text style={styles.actionText}>Close</Text>
        </Pressable>
      </View>
    )
  }

  const when = dateTime(file.createdAt)
  const busy = actions.busyFor(file.id)

  function remove(target: DriveFile) {
    const neighbour = media[index + 1] ?? media[index - 1]
    void actions.remove(target).then((deleted) => {
      if (!deleted) return
      if (neighbour) setCurrentId(neighbour.id)
      else close()
    })
  }

  function details(target: DriveFile) {
    tap()
    const stamp = dateTime(target.createdAt)
    Alert.alert(
      'Details',
      [target.name, `${fileExt(target.name)} · ${formatSize(target.size)}`, stamp ? `${stamp.date}, ${stamp.time}` : null, 'Saved in Telegram']
        .filter(Boolean)
        .join('\n'),
    )
  }

  return (
    <View style={styles.root}>
      <StatusBar style="light" hidden={!chrome} animated />
      <Animated.View style={[StyleSheet.absoluteFill, styles.black, backdrop]} />
      <GestureDetector gesture={dismiss}>
        <Animated.View style={[styles.fill, pageStyle]}>
          <FlatList
            ref={pager}
            data={media}
            horizontal
            pagingEnabled
            scrollEnabled={!zoomed}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={initialIndex}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(item) => item.id}
            windowSize={3}
            initialNumToRender={1}
            maxToRenderPerBatch={2}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={{ itemVisiblePercentThreshold: 60 }}
            renderItem={({ item }) => (
              <View style={{ width, height }}>
                {item.mimeType.startsWith('video/') ? (
                  <VideoPage file={item} client={client} active={item.id === currentId} width={width} height={height} />
                ) : (
                  <ZoomableImage
                    source={{ uri: client.fileUrl(item.id, 'preview'), headers: client.authHeaders() }}
                    width={width}
                    height={height}
                    zoomed={zoomed && item.id === currentId}
                    onZoomChange={setZoomed}
                    onTap={() => setChrome((shown) => !shown)}
                    label={item.name}
                  />
                )}
              </View>
            )}
          />
        </Animated.View>
      </GestureDetector>

      {chrome ? (
        <>
          <View style={[styles.top, { paddingTop: insets.top + 4 }]}>
            <ChromeButton name="arrow-back" label="Back" onPress={close} />
            <View style={styles.titleBox}>
              <Text style={styles.title} numberOfLines={1}>
                {when ? when.date : file.name}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {when ? when.time : formatSize(file.size)}
              </Text>
            </View>
            <ChromeButton name="more-vert" label="Details" onPress={() => details(file)} />
          </View>

          <View style={[styles.bottom, { paddingBottom: insets.bottom + 8 }]}>
            {media.length > 1 ? (
              <FlatList
                ref={strip}
                data={media}
                horizontal
                showsHorizontalScrollIndicator={false}
                keyExtractor={(item) => item.id}
                getItemLayout={(_, i) => ({ length: STRIP_SIZE + STRIP_GAP, offset: (STRIP_SIZE + STRIP_GAP) * i, index: i })}
                initialScrollIndex={Math.max(0, initialIndex - 3)}
                contentContainerStyle={styles.strip}
                renderItem={({ item, index: i }) => <StripThumb file={item} client={client} active={item.id === file.id} onPress={() => jump(i)} />}
              />
            ) : null}
            <View style={styles.actions}>
              <Action icon="share" label={busy === 'download' ? 'Sharing…' : 'Share'} disabled={!!busy} onPress={() => void actions.download(file)} />
              <Action icon="info-outline" label="Info" onPress={() => details(file)} />
              <Action icon="drive-file-move-outline" label="Folder" onPress={() => router.push({ pathname: '/move', params: { id: file.id } })} />
              <Action icon="delete-outline" label={busy === 'delete' ? 'Deleting…' : 'Bin'} disabled={!!busy} onPress={() => remove(file)} />
            </View>
            {actions.messageFor(file.id) ? <Text style={styles.message}>{actions.messageFor(file.id)}</Text> : null}
          </View>
        </>
      ) : null}
    </View>
  )
}

/** Only the visible page owns a player, so swiping through videos never decodes more than one. */
function VideoPage({ file, client, active, width, height }: { file: DriveFile; client: PocketClient; active: boolean; width: number; height: number }) {
  const preview = useVideoThumbnail(client, file.id, true)
  if (!active) {
    return preview?.thumbnail ? <Image source={preview.thumbnail} style={{ width, height }} contentFit="contain" /> : <View style={{ width, height }} />
  }
  return <ActiveVideo file={file} client={client} width={width} height={height} />
}

function ActiveVideo({ file, client, width, height }: { file: DriveFile; client: PocketClient; width: number; height: number }) {
  const player = useVideoPlayer({ uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }, (p) => p.play())
  return <VideoView player={player} style={{ width, height }} nativeControls contentFit="contain" />
}

function StripThumb({ file, client, active, onPress }: { file: DriveFile; client: PocketClient; active: boolean; onPress: () => void }) {
  const styles = useStyles(makeStyles)
  const video = file.mimeType.startsWith('video/')
  const preview = useVideoThumbnail(client, file.id, video)
  const source = video ? preview?.thumbnail : { uri: client.fileUrl(file.id, 'preview'), headers: client.authHeaders() }
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Show ${file.name}`} onPress={onPress} style={[styles.thumb, active && styles.thumbActive]}>
      {source ? <Image source={source} style={StyleSheet.absoluteFill} contentFit="cover" recyclingKey={file.id} cachePolicy="memory-disk" /> : null}
    </Pressable>
  )
}

function ChromeButton({ name, label, onPress }: { name: keyof typeof MaterialIcons.glyphMap; label: string; onPress: () => void }) {
  const styles = useStyles(makeStyles)
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6} style={({ pressed }) => [styles.chromeButton, pressed && styles.pressed]}>
      <MaterialIcons name={name} size={24} color="#fff" />
    </Pressable>
  )
}

function Action({ icon, label, onPress, disabled }: { icon: keyof typeof MaterialIcons.glyphMap; label: string; onPress: () => void; disabled?: boolean }) {
  const styles = useStyles(makeStyles)
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.action, (pressed || disabled) && styles.pressed]}
    >
      <MaterialIcons name={icon} size={24} color="#fff" />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: 'transparent' },
    black: { backgroundColor: '#000' },
    fill: { flex: 1 },
    center: { alignItems: 'center', justifyContent: 'center', gap: 16, backgroundColor: '#000' },
    missing: { fontFamily: fonts.body, fontSize: 15, color: '#fff' },
    missingButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.15)' },
    top: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 6,
      paddingBottom: 8,
      backgroundColor: 'rgba(0,0,0,0.35)',
    },
    titleBox: { flex: 1, minWidth: 0, paddingHorizontal: 6 },
    title: { fontFamily: fonts.bodyStrong, fontSize: 16, color: '#fff' },
    subtitle: { fontFamily: fonts.body, fontSize: 12, color: 'rgba(255,255,255,0.75)' },
    chromeButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
    pressed: { opacity: 0.55 },
    bottom: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 10, gap: 10, backgroundColor: 'rgba(0,0,0,0.35)' },
    strip: { paddingHorizontal: 12 },
    thumb: { width: STRIP_SIZE, height: STRIP_SIZE, marginRight: STRIP_GAP, borderRadius: 6, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.12)', opacity: 0.6 },
    thumbActive: { opacity: 1, borderWidth: 2, borderColor: colors.accent },
    actions: { flexDirection: 'row', justifyContent: 'space-around' },
    action: { alignItems: 'center', gap: 4, minWidth: 72, paddingVertical: 4 },
    actionText: { fontFamily: fonts.bodyMedium, fontSize: 12, color: '#fff' },
    message: { fontFamily: fonts.body, fontSize: 12, color: 'rgba(255,255,255,0.85)', textAlign: 'center', paddingHorizontal: 16 },
  })
