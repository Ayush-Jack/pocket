import { describe, expect, it } from 'vitest'
import { MAX_UPLOAD_BYTES, fileExt, formatSize, itemCount, nextProgress, splitBySize, toView, visibleFiles, type DriveFile } from './files'

function file(id: string, mimeType: string, status = 'UPLOADED'): DriveFile {
  return { id, name: `${id}.bin`, mimeType, size: 10, status, thumbnailStatus: 'NONE', folderId: null }
}

const files = [
  file('photo', 'image/jpeg'),
  file('clip', 'video/mp4'),
  file('doc', 'application/pdf'),
  file('gone', 'image/png', 'DELETED'),
]

describe('drive views', () => {
  it('filters like the web board and hides deleted files', () => {
    expect(visibleFiles(files, 'all').map((f) => f.id)).toEqual(['photo', 'clip', 'doc'])
    expect(visibleFiles(files, 'photos').map((f) => f.id)).toEqual(['photo'])
    expect(visibleFiles(files, 'videos').map((f) => f.id)).toEqual(['clip'])
    expect(visibleFiles(files, 'documents').map((f) => f.id)).toEqual(['doc'])
  })

  it('falls back to all for unknown view params', () => {
    expect(toView('photos')).toBe('photos')
    expect(toView('nope')).toBe('all')
    expect(toView(undefined)).toBe('all')
  })
})

describe('formatting', () => {
  it('formats sizes with the web thresholds', () => {
    expect(formatSize(512)).toBe('512 B')
    expect(formatSize(1536)).toBe('1.5 KB')
    expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB')
    expect(formatSize(3 * 1024 * 1024 * 1024)).toBe('3.00 GB')
  })

  it('derives extension badges', () => {
    expect(fileExt('report.final.pdf')).toBe('PDF')
    expect(fileExt('archive.tar.gzip')).toBe('GZIP')
    expect(fileExt('README')).toBe('FILE')
    expect(fileExt('trailing.')).toBe('FILE')
  })

  it('counts items', () => {
    expect(itemCount(1)).toBe('1 item')
    expect(itemCount(0)).toBe('0 items')
  })
})

describe('2 GB upload limit', () => {
  it('uses the shared limit and refuses bigger or empty files', () => {
    expect(MAX_UPLOAD_BYTES).toBe(2000 * 1024 * 1024)
    const picked = [{ size: 0 }, { size: 1 }, { size: MAX_UPLOAD_BYTES }, { size: MAX_UPLOAD_BYTES + 1 }]
    const { allowed, tooBig } = splitBySize(picked)
    expect(allowed).toEqual([{ size: 1 }, { size: MAX_UPLOAD_BYTES }])
    expect(tooBig).toEqual([{ size: MAX_UPLOAD_BYTES + 1 }])
  })
})

describe('nextProgress', () => {
  it('reports progress only when it moved at least 1%', () => {
    expect(nextProgress(0, 50, 100)).toBe(0.5)
    expect(nextProgress(0.5, 50.5, 100)).toBeNull()
    expect(nextProgress(0.5, 52, 100)).toBe(0.52)
  })

  it('always reports completion and clamps overshoot', () => {
    expect(nextProgress(0.995, 100, 100)).toBe(1)
    expect(nextProgress(0.5, 130, 100)).toBe(1)
    expect(nextProgress(1, 100, 100)).toBeNull()
  })

  it('ignores unknown totals', () => {
    expect(nextProgress(0, 10, 0)).toBeNull()
  })
})
