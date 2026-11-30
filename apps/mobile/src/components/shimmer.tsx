import { createContext, useCallback, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { StyleSheet } from 'react-native'
import { useTheme } from '../state/theme'
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated'

interface ShimmerDriver {
  progress: SharedValue<number>
  /** Called by each mounted shimmer; returns its cleanup. The loop runs only while one is mounted. */
  retain: () => () => void
}

const ShimmerContext = createContext<ShimmerDriver | null>(null)

/** One shared animation clock for every skeleton on screen, so 30 tiles cost one animation. */
export function ShimmerProvider({ children }: { children: ReactNode }) {
  const progress = useSharedValue(0)
  const count = useRef(0)

  const retain = useCallback(() => {
    count.current += 1
    if (count.current === 1) {
      progress.set(0)
      progress.set(withRepeat(withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) }), -1, false))
    }
    return () => {
      count.current -= 1
      if (count.current === 0) cancelAnimation(progress)
    }
  }, [progress])

  const value = useMemo(() => ({ progress, retain }), [progress, retain])
  return <ShimmerContext.Provider value={value}>{children}</ShimmerContext.Provider>
}

/** YouTube-style light band sweeping across a placeholder. Place inside a box with overflow hidden. */
export function Shimmer({ width }: { width: number }) {
  const driver = useContext(ShimmerContext)
  if (!driver) throw new Error('Shimmer must be used inside ShimmerProvider')
  const { progress, retain } = driver

  useEffect(() => retain(), [retain])

  const { dark } = useTheme()
  const band = width * 0.8
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -band + progress.value * (width + band) }] }))

  return <Animated.View pointerEvents="none" style={[styles.band, dark && styles.bandDark, { width: band }, style]} />
}

const styles = StyleSheet.create({
  band: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.65) 50%, rgba(255,255,255,0) 100%)',
  },
  bandDark: {
    backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.07) 50%, rgba(255,255,255,0) 100%)',
  },
})
