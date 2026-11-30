import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { DEFAULT_ANDROID_APK_URL, androidApkUrl } from './android-app'

describe('androidApkUrl', () => {
  it('uses the stable latest-release asset by default', () => {
    assert.equal(androidApkUrl(undefined), DEFAULT_ANDROID_APK_URL)
    assert.equal(androidApkUrl('  '), DEFAULT_ANDROID_APK_URL)
    assert.equal(DEFAULT_ANDROID_APK_URL, 'https://github.com/Ayush-Jack/pocket/releases/latest/download/pocket-android.apk')
  })

  it('honours an override', () => {
    assert.equal(androidApkUrl(' https://example.com/pocket.apk '), 'https://example.com/pocket.apk')
  })
})
