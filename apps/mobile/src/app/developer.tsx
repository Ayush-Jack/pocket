import { Image } from 'expo-image'
import { router } from 'expo-router'
import * as Linking from 'expo-linking'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Screen } from '../components/screen'
import { BrandHeader, Card, PillButton } from '../components/ui'
import { fonts, type Theme } from '../theme'
import { useStyles, useTheme } from '../state/theme'

const photo = require('../../assets/developer.jpg')

/** Same links and copy as the web /developer page. */
const profiles = [
  { href: 'https://github.com/Ayush-Jack', label: 'GitHub', handle: '@Ayush-Jack', tint: 'lilac' },
  { href: 'https://www.linkedin.com/in/ayush-srivastava0110/', label: 'LinkedIn', handle: 'ayush-srivastava0110', tint: 'mint' },
  { href: 'https://www.ayushsrivastava.me/', label: 'Portfolio', handle: 'ayushsrivastava.me', tint: 'peach' },
] as const

export default function Developer() {
  const styles = useStyles(makeStyles)
  const { clay, colors, text } = useTheme()
  return (
    <Screen>
      <Card>
        <BrandHeader title="Developer" />
      </Card>
      <Card>
        <Image source={photo} style={styles.photo} contentFit="cover" accessibilityLabel="Ayush Srivastava" />
        <Text style={styles.kicker}>01 · Meet the Developer</Text>
        <Text style={styles.hero}>Built with curiosity. Designed for simplicity.</Text>
        <Text style={styles.lead}>Hey, I&apos;m Ayush Srivastava, the developer behind Pocket.</Text>
        <Text style={text.muted}>
          I built Pocket with a simple idea in mind: managing personal files should be effortless. By combining the familiarity of Telegram with a clean file-management experience, I&apos;m working to make storing and organizing files simpler.
        </Text>
        <View style={styles.links}>
          {profiles.map((profile) => (
            <Pressable
              key={profile.href}
              accessibilityRole="link"
              accessibilityLabel={`${profile.label}, ${profile.handle}`}
              onPress={() => void Linking.openURL(profile.href)}
              style={[clay.pill, styles.link, { backgroundColor: colors[profile.tint] }]}
            >
              <View style={styles.linkText}>
                <Text style={styles.linkLabel}>{profile.label}</Text>
                <Text style={text.mono}>{profile.handle}</Text>
              </View>
              <Text style={styles.arrow}>↗</Text>
            </Pressable>
          ))}
        </View>
      </Card>
      <Card>
        <Text style={styles.h2}>Why I built Pocket.</Text>
        <Text style={text.muted}>I built Pocket to make cloud storage more accessible, without expensive plans or strict storage limits.</Text>
        <Text style={text.muted}>That idea led to Pocket — a personal file-management tool that uses your own Telegram account to store and organize files.</Text>
        <Text style={text.muted}>
          I&apos;m building Pocket to make the experience feel simple, familiar, and accessible. It&apos;s an ongoing journey of learning, experimenting, and improving the product one step at a time.
        </Text>
      </Card>
      <Card style={{ backgroundColor: colors.accent }}>
        <Text style={styles.kicker}>04 · A NOTE FROM ME</Text>
        <Text style={styles.h2}>A Note from Me</Text>
        <Text style={styles.lead}>Pocket is more than just a side project for me. It&apos;s an opportunity to turn a simple idea into something genuinely useful.</Text>
        <Text style={text.muted}>
          I&apos;m continuously learning, experimenting, fixing things, and finding ways to make Pocket better. There&apos;s still a lot to build, and that&apos;s what makes the journey exciting.
        </Text>
        <Text style={styles.lead}>Thanks for giving Pocket a try💙</Text>
      </Card>
      <PillButton label="Back to Pocket" tint={colors.accent} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} style={styles.fit} />
    </Screen>
  )
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    photo: { width: '100%', aspectRatio: 4 / 5, borderRadius: 22, backgroundColor: colors.well },
    kicker: { fontFamily: fonts.mono, fontSize: 11, letterSpacing: 2, textTransform: 'uppercase', color: colors.muted },
    hero: { fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.ink },
    lead: { fontFamily: fonts.bodyMedium, fontSize: 16, lineHeight: 23, color: colors.ink },
    links: { gap: 10 },
    link: { paddingHorizontal: 16, paddingVertical: 12, justifyContent: 'space-between' },
    linkText: { gap: 2 },
    linkLabel: { fontFamily: fonts.display, fontSize: 16, color: colors.ink },
    arrow: { fontFamily: fonts.mono, fontSize: 16, color: colors.ink },
    h2: { fontFamily: fonts.display, fontSize: 26, color: colors.ink },
    fit: { alignSelf: 'flex-start' },
  })
