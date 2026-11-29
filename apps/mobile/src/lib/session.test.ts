import { describe, expect, it } from 'vitest'
import { isSessionId, sessionIdFromBytes } from './session'

describe('session ids', () => {
  it('builds the same 32-char hex id the web middleware accepts', () => {
    const id = sessionIdFromBytes(new Uint8Array(16).fill(171))
    expect(id).toBe('ab'.repeat(16))
    expect(isSessionId(id)).toBe(true)
  })

  it('pads single-digit bytes', () => {
    expect(sessionIdFromBytes(new Uint8Array(16)).length).toBe(32)
  })

  it('rejects the wrong byte count and malformed ids', () => {
    expect(() => sessionIdFromBytes(new Uint8Array(8))).toThrow()
    expect(isSessionId('ABCDEF'.repeat(5) + 'ab')).toBe(false)
    expect(isSessionId('a'.repeat(31))).toBe(false)
    expect(isSessionId(undefined)).toBe(false)
  })
})
