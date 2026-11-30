import { describe, expect, it, vi } from 'vitest'
import { queueShared, sharedCount, sharedToPicked, subscribeShared, takeShared } from './share-inbox'

describe('sharedToPicked', () => {
  it('maps shared files and reads missing sizes', () => {
    const sizeOf = vi.fn(() => 42)
    const picked = sharedToPicked(
      [
        { path: 'file:///cache/IMG_1.jpg', fileName: 'IMG_1.jpg', mimeType: 'image/jpeg', size: 1000 },
        { path: 'file:///cache/report%20final.pdf', fileName: null, mimeType: 'application/pdf', size: null },
        { path: null, fileName: 'lost.txt', mimeType: 'text/plain', size: 1 },
      ],
      sizeOf,
    )
    expect(picked).toEqual([
      { uri: 'file:///cache/IMG_1.jpg', name: 'IMG_1.jpg', size: 1000, mimeType: 'image/jpeg' },
      { uri: 'file:///cache/report%20final.pdf', name: 'report final.pdf', size: 42, mimeType: 'application/pdf' },
    ])
    expect(sizeOf).toHaveBeenCalledTimes(1)
  })
})

describe('share inbox', () => {
  it('holds files until taken and notifies listeners', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeShared(listener)
    queueShared([{ uri: 'a', name: 'a', size: 1 }])
    queueShared([{ uri: 'b', name: 'b', size: 2 }])
    expect(sharedCount()).toBe(2)
    expect(takeShared().map((f) => f.name)).toEqual(['a', 'b'])
    expect(sharedCount()).toBe(0)
    expect(takeShared()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(3)
    unsubscribe()
    queueShared([{ uri: 'c', name: 'c', size: 3 }])
    expect(listener).toHaveBeenCalledTimes(3)
    takeShared()
  })
})
