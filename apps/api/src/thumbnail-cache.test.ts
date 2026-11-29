import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ThumbnailCache } from './thumbnail-cache'

function makeCache(enabled = true): ThumbnailCache {
  return new ThumbnailCache({
    enabled,
    queueEnabled: true,
    redisUrl: 'https://redis.example.com',
    redisToken: 'token',
    lockTtlSec: 20,
    metaTtlSec: 99,
  })
}

describe('ThumbnailCache', () => {
  it('returns null when disabled and does not call fetch', async () => {
    let called = false
    const restore = globalThis.fetch
    globalThis.fetch = (async () => {
      called = true
      throw new Error('should not call')
    }) as typeof fetch
    const cache = makeCache(false)
    const meta = await cache.getMeta('abc')
    assert.equal(meta, null)
    assert.equal(called, false)
    globalThis.fetch = restore
  })

  it('stores meta with SETEX and parses GET', async () => {
    const calls: string[] = []
    const restore = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      calls.push(url)
      if (url.includes('/GET/')) {
        return {
          ok: true,
          json: async () => ({ result: JSON.stringify({ status: 'READY', fileId: '11', mimeType: 'image/jpeg' }) }),
        } as Response
      }
      return {
        ok: true,
        json: async () => ({ result: 'OK' }),
      } as Response
    }) as typeof fetch

    const cache = makeCache(true)
    await cache.setMeta('f/1', { status: 'PENDING' })
    const meta = await cache.getMeta('f/1')
    assert.equal(meta?.status, 'READY')
    assert.equal(meta?.fileId, '11')
    assert.equal(calls.some((item) => item.includes('/SETEX/thumb%3Ameta%3Af%2F1/99/')), true)
    assert.equal(calls.some((item) => item.includes('/GET/thumb%3Ameta%3Af%2F1')), true)
    globalThis.fetch = restore
  })

  it('acquires lock only on OK response and supports queue operations', async () => {
    const restore = globalThis.fetch
    const responses = ['OK', null, 'queued-file']
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input)
      let result: unknown = 'OK'
      if (url.includes('/SET/')) result = responses.shift() ?? null
      if (url.includes('/RPOP/')) result = responses.pop() ?? null
      return { ok: true, json: async () => ({ result }) } as Response
    }) as typeof fetch

    const cache = makeCache(true)
    assert.equal(await cache.acquireLock('abc'), true)
    assert.equal(await cache.acquireLock('abc'), false)
    await cache.enqueue('abc')
    assert.equal(await cache.dequeue(), 'queued-file')
    globalThis.fetch = restore
  })
})
