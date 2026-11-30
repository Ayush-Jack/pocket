import { describe, expect, it } from 'vitest'
import { cleanFolderName, filesInFolder, folderOf } from './folders'
import type { DriveFile } from './files'

const file = (id: string, folderId: string | null, status = 'UPLOADED'): DriveFile => ({
  id,
  name: `${id}.txt`,
  mimeType: 'text/plain',
  size: 1,
  status,
  thumbnailStatus: 'MISSING',
  folderId,
})

describe('folders', () => {
  it('cleans names like the API', () => {
    expect(cleanFolderName('  Goa   trip ')).toBe('Goa trip')
    expect(cleanFolderName('   ')).toBeNull()
    expect(cleanFolderName('a'.repeat(65))).toBeNull()
    expect(cleanFolderName('हिन्दी')).toBe('हिन्दी')
  })

  it('lists live files in a folder and finds a file folder', () => {
    const files = [file('a', 'f1'), file('b', 'root'), file('c', 'f1', 'DELETED')]
    expect(filesInFolder(files, 'f1').map((f) => f.id)).toEqual(['a'])
    const folders = [{ id: 'f1', name: 'Trips', fileCount: 1, createdAt: '', updatedAt: '' }]
    expect(folderOf(files[0], folders)?.name).toBe('Trips')
    expect(folderOf(files[1], folders)).toBeNull()
  })
})
