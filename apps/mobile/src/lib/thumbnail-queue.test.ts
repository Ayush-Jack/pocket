import { describe, expect, it, vi } from 'vitest'
import { createThumbnailQueue } from './thumbnail-queue'

describe('createThumbnailQueue', () => {
  it('runs one job at a time in request order', async () => {
    const order: string[] = []
    let active = 0
    let maxActive = 0
    const queue = createThumbnailQueue(async (id) => {
      active += 1
      maxActive = Math.max(maxActive, active)
      order.push(id)
      await new Promise((resolve) => setTimeout(resolve, 5))
      active -= 1
      return `thumb-${id}`
    })
    const results = await Promise.all([queue.get('a'), queue.get('b'), queue.get('c')])
    expect(results).toEqual(['thumb-a', 'thumb-b', 'thumb-c'])
    expect(order).toEqual(['a', 'b', 'c'])
    expect(maxActive).toBe(1)
  })

  it('dedupes concurrent requests and caches results', async () => {
    const generate = vi.fn(async (id: string) => `thumb-${id}`)
    const queue = createThumbnailQueue(generate)
    expect(queue.peek('a')).toBeUndefined()
    await Promise.all([queue.get('a'), queue.get('a')])
    await queue.get('a')
    expect(generate).toHaveBeenCalledTimes(1)
    expect(queue.peek('a')).toBe('thumb-a')
  })

  it('caches a failure as null and keeps the queue moving', async () => {
    const queue = createThumbnailQueue(async (id) => {
      if (id === 'bad') throw new Error('no frame')
      return id
    })
    expect(await queue.get('bad')).toBeNull()
    expect(queue.peek('bad')).toBeNull()
    expect(await queue.get('ok')).toBe('ok')
  })
})
