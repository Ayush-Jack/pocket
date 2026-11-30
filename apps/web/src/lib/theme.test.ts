import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { THEME_SCRIPT } from './theme'

/** Runs the <head> script against a tiny fake DOM and returns what it set on <html>. */
function runScript(stored: string | null, osDark: boolean) {
  const attrs: Record<string, string> = {}
  const listeners: Record<string, () => void> = {}
  const media = { matches: osDark, addEventListener: (_: string, fn: () => void) => (listeners.media = fn) }
  const window = {
    matchMedia: () => media,
    addEventListener: () => undefined,
    dispatchEvent: () => true,
  } as Record<string, unknown>
  const document = { documentElement: { setAttribute: (name: string, value: string) => (attrs[name] = value) } }
  const localStorage = { getItem: () => stored }
  new Function('window', 'document', 'localStorage', 'Event', THEME_SCRIPT)(window, document, localStorage, class {})
  return { attrs, media, listeners, window }
}

describe('theme head script', () => {
  it('uses the saved choice', () => {
    assert.deepEqual(runScript('dark', false).attrs, { 'data-theme': 'dark', 'data-theme-pref': 'dark' })
    assert.deepEqual(runScript('light', true).attrs, { 'data-theme': 'light', 'data-theme-pref': 'light' })
  })

  it('follows the OS when nothing (or junk) is saved, and keeps following it', () => {
    const run = runScript(null, true)
    assert.deepEqual(run.attrs, { 'data-theme': 'dark', 'data-theme-pref': 'system' })
    run.media.matches = false
    run.listeners.media?.()
    assert.equal(run.attrs['data-theme'], 'light')
    assert.equal(runScript('purple', false).attrs['data-theme-pref'], 'system')
  })

  it('exposes a re-apply hook for the settings page', () => {
    assert.equal(typeof runScript(null, false).window.__pocketTheme, 'function')
  })
})
