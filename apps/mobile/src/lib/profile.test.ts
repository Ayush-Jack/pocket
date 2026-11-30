import { describe, expect, it } from 'vitest'
import { AVATAR_EMOJIS, cleanDisplayName, photoProblem } from './profile'

describe('profile helpers', () => {
  it('cleans display names; blank means "use the Telegram name"', () => {
    expect(cleanDisplayName('  Ayush   S ')).toBe('Ayush S')
    expect(cleanDisplayName('   ')).toBeNull()
  })

  it('accepts supported photos under 5 MB only', () => {
    expect(photoProblem('image/jpeg', 1000)).toBeNull()
    expect(photoProblem('image/png', undefined)).toBeNull()
    expect(photoProblem('image/heic', 1000)).toContain('JPEG')
    expect(photoProblem(null, 1000)).toContain('JPEG')
    expect(photoProblem('image/jpeg', 6 * 1024 * 1024)).toBe('Use a photo under 5 MB.')
  })

  it('offers 32 distinct emoji', () => {
    expect(new Set(AVATAR_EMOJIS).size).toBe(32)
  })
})
