import assert from 'node:assert/strict'
import path from 'node:path'
import { describe, it } from 'node:test'
import { isDeviceSessionId, readThumbnailRuntimeConfig, repoRootFrom } from './runtime-config'

describe('repoRootFrom', () => {
  it('finds the repository root from apps/api/src', () => {
    const moduleDir = path.join('D:\\Project\\telegram drive', 'apps', 'api', 'src')
    assert.equal(repoRootFrom(moduleDir), path.resolve('D:\\Project\\telegram drive'))
  })
})

describe('isDeviceSessionId', () => {
  it('accepts a 32-character hex id', () => {
    assert.equal(isDeviceSessionId('a'.repeat(32)), true)
  })

  it('rejects path tricks and other browsers ids', () => {
    assert.equal(isDeviceSessionId('../local'), false)
    assert.equal(isDeviceSessionId('local'), false)
    assert.equal(isDeviceSessionId(`${'a'.repeat(32)}/database`), false)
    assert.equal(isDeviceSessionId(''), false)
  })
})

describe('readThumbnailRuntimeConfig', () => {
  const original = { ...process.env }

  function resetEnv(): void {
    for (const key of Object.keys(process.env)) {
      delete process.env[key]
    }
    Object.assign(process.env, original)
  }

  it('enables redis by default when credentials are present', () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
    delete process.env.THUMBNAIL_REDIS_ENABLED
    const config = readThumbnailRuntimeConfig()
    assert.equal(config.enabled, true)
    assert.equal(config.queueEnabled, true)
    assert.equal(config.lockTtlSec, 30)
    assert.equal(config.metaTtlSec, 3600)
    resetEnv()
  })

  it('allows explicit disable and custom ttl values', () => {
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io'
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token'
    process.env.THUMBNAIL_REDIS_ENABLED = 'false'
    process.env.THUMBNAIL_QUEUE_ENABLED = 'false'
    process.env.THUMBNAIL_LOCK_TTL_SEC = '12'
    process.env.THUMBNAIL_META_TTL_SEC = '44'
    const config = readThumbnailRuntimeConfig()
    assert.equal(config.enabled, false)
    assert.equal(config.queueEnabled, false)
    assert.equal(config.lockTtlSec, 12)
    assert.equal(config.metaTtlSec, 44)
    resetEnv()
  })
})
