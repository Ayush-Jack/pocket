import assert from 'node:assert/strict'
import { describe, it } from 'vitest'
import { isSessionId, newSessionId, SESSION_COOKIE } from './pocket-session'

describe('isSessionId', () => {
  it('accepts a 32-character hex id', () => {
    assert.equal(isSessionId('a'.repeat(32)), true)
    assert.equal(isSessionId('0123456789abcdef0123456789abcdef'), true)
  })

  it('rejects path tricks and other browser ids', () => {
    assert.equal(isSessionId('../local'), false)
    assert.equal(isSessionId('local'), false)
    assert.equal(isSessionId('A'.repeat(32)), false)
    assert.equal(isSessionId('a'.repeat(31)), false)
    assert.equal(isSessionId(undefined), false)
  })
})

describe('newSessionId', () => {
  it('returns a valid session id', () => {
    const id = newSessionId()
    assert.equal(isSessionId(id), true)
  })
})

describe('SESSION_COOKIE', () => {
  it('uses the pocket_session cookie name', () => {
    assert.equal(SESSION_COOKIE, 'pocket_session')
  })
})
