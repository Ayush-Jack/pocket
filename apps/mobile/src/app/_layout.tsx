import { Fraunces_500Medium } from '@expo-google-fonts/fraunces/500Medium'
import { Fraunces_600SemiBold } from '@expo-google-fonts/fraunces/600SemiBold'
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono/400Regular'
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium'
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular'
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium'
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold'
import { useFonts } from 'expo-font'
import { Stack } from 'expo-router'
import { ShareIntentProvider } from 'expo-share-intent'
import * as SplashScreen from 'expo-splash-screen'
import { GestureHandlerRootView } from 'react-native-gesture-handler'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { ShareIntentHandler } from '../components/share-intent-handler'
import { ShimmerProvider } from '../components/shimmer'
import { PocketProvider } from '../state/pocket'
import { ThemeProvider, ThemeStatusBar, useTheme } from '../state/theme'

void SplashScreen.preventAutoHideAsync()
SplashScreen.setOptions({ duration: 250, fade: true })

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_500Medium,
  })

  if (!loaded && !error) return null

  return (
    // Hide the splash once the first screen has laid out (the centered loader matches it), not before.
    <GestureHandlerRootView style={{ flex: 1 }} onLayout={() => SplashScreen.hide()}>
      {/* Files are moved out of the intent immediately, so keep it when the app goes to background. */}
      <ShareIntentProvider options={{ resetOnBackground: false }}>
        <SafeAreaProvider>
          <ThemeProvider>
            <ShimmerProvider>
              <PocketProvider>
                <ShareIntentHandler />
                <AppStack />
              </PocketProvider>
            </ShimmerProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </ShareIntentProvider>
    </GestureHandlerRootView>
  )
}

function AppStack() {
  const { colors } = useTheme()
  return (
    <>
      <ThemeStatusBar />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.clay } }}>
        <Stack.Screen name="viewer" options={{ animation: 'fade', presentation: 'transparentModal', contentStyle: { backgroundColor: 'transparent' } }} />
      </Stack>
    </>
  )
}
