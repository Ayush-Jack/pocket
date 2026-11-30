import { Image, type ImageSource } from 'expo-image'
import { StyleSheet } from 'react-native'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { scheduleOnRN } from 'react-native-worklets'

const MAX_SCALE = 5
const DOUBLE_TAP_SCALE = 2.5

function clamp(value: number, min: number, max: number): number {
  'worklet'
  return Math.min(Math.max(value, min), max)
}

/** Full-screen photo with pinch, double-tap and pan zoom. Reports zoom so the pager can lock swiping. */
export function ZoomableImage({
  source,
  width,
  height,
  zoomed,
  onZoomChange,
  onTap,
  label,
}: {
  source: ImageSource
  width: number
  height: number
  zoomed: boolean
  onZoomChange: (zoomed: boolean) => void
  onTap: () => void
  label: string
}) {
  const scale = useSharedValue(1)
  const savedScale = useSharedValue(1)
  const x = useSharedValue(0)
  const y = useSharedValue(0)
  const savedX = useSharedValue(0)
  const savedY = useSharedValue(0)

  const bound = (value: number, size: number, s: number) => {
    'worklet'
    const max = Math.max(0, (size * s - size) / 2)
    return clamp(value, -max, max)
  }

  const reset = () => {
    'worklet'
    scale.value = withTiming(1)
    x.value = withTiming(0)
    y.value = withTiming(0)
    savedScale.value = 1
    savedX.value = 0
    savedY.value = 0
    scheduleOnRN(onZoomChange, false)
  }

  const settle = () => {
    'worklet'
    if (scale.value <= 1.01) {
      reset()
      return
    }
    savedScale.value = scale.value
    x.value = withTiming(bound(x.value, width, scale.value))
    y.value = withTiming(bound(y.value, height, scale.value))
    savedX.value = bound(x.value, width, scale.value)
    savedY.value = bound(y.value, height, scale.value)
    scheduleOnRN(onZoomChange, true)
  }

  const pinch = Gesture.Pinch()
    .onUpdate((event) => {
      scale.value = clamp(savedScale.value * event.scale, 0.8, MAX_SCALE)
    })
    .onEnd(settle)

  const pan = Gesture.Pan()
    .enabled(zoomed)
    .averageTouches(true)
    .onUpdate((event) => {
      x.value = savedX.value + event.translationX
      y.value = savedY.value + event.translationY
    })
    .onEnd(settle)

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd((event) => {
      if (savedScale.value > 1.01) {
        reset()
        return
      }
      const next = DOUBLE_TAP_SCALE
      const toX = bound((width / 2 - event.x) * (next - 1), width, next)
      const toY = bound((height / 2 - event.y) * (next - 1), height, next)
      scale.value = withTiming(next)
      x.value = withTiming(toX)
      y.value = withTiming(toY)
      savedScale.value = next
      savedX.value = toX
      savedY.value = toY
      scheduleOnRN(onZoomChange, true)
    })

  const singleTap = Gesture.Tap().onEnd(() => {
    scheduleOnRN(onTap)
  })

  const gesture = Gesture.Simultaneous(pinch, pan, Gesture.Exclusive(doubleTap, singleTap))

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }))

  return (
    <GestureDetector gesture={gesture}>
      <Animated.View style={[{ width, height }, style]}>
        <Image source={source} style={StyleSheet.absoluteFill} contentFit="contain" transition={150} accessibilityLabel={label} cachePolicy="memory-disk" />
      </Animated.View>
    </GestureDetector>
  )
}
