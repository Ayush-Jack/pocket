/**
 * User folders. Folders are metadata only: files stay in Telegram Saved Messages and a folder
 * just groups their DB rows. Folders sit one level under the user's existing root folder
 * ("My Drive"), so the existing unique (userId, parentId, name) index keeps names unique.
 * The gateway serves these routes from Postgres, so the auth worker does not change.
 */

export const MAX_FOLDER_NAME_LENGTH = 64
export const MAX_MOVE_FILES = 200

export interface FolderAccount {
  userId: string
  /** The user's root folder ("My Drive"). Files that are not in a user folder live here. */
  folderId: string
}

export interface FolderRecord {
  id: string
  name: string
  fileCount: number
  createdAt: Date
  updatedAt: Date
}

export interface FolderFile {
  id: string
  name: string
  mimeType: string
  size: number
  status: string
  thumbnailStatus: string
  folderId: string | null
  createdAt: string
}

export interface FolderStore {
  list(userId: string, rootId: string): Promise<FolderRecord[]>
  /** Case-insensitive name lookup among the user's folders. */
  findByName(userId: string, rootId: string, name: string): Promise<{ id: string } | null>
  create(userId: string, rootId: string, name: string): Promise<FolderRecord>
  rename(userId: string, rootId: string, id: string, name: string): Promise<FolderRecord | null>
  /** Moves the folder's files back to the root, then deletes the folder. Null when not found. */
  remove(userId: string, rootId: string, id: string): Promise<{ movedFiles: number } | null>
  /** True for the root or one of the user's folders. */
  owns(userId: string, rootId: string, folderId: string): Promise<boolean>
  /** Moves the user's own, non-deleted files. Returns how many moved. */
  moveFiles(userId: string, fileIds: string[], folderId: string): Promise<number>
  listFiles(userId: string, folderId: string): Promise<FolderFile[]>
}

export interface FolderReply {
  status: number
  body: Record<string, unknown>
}

/** Trimmed folder name, or null when empty, too long, or containing control characters. */
export function readFolderName(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const raw = (body as Record<string, unknown>).name
  if (typeof raw !== 'string') return null
  const name = raw.trim().replace(/\s+/g, ' ')
  if (name.length === 0 || name.length > MAX_FOLDER_NAME_LENGTH) return null
  if (/[\u0000-\u001f\u007f]/.test(name)) return null
  return name
}

/** True for the routes the gateway answers itself. */
export function isFolderRoute(method: string, pathName: string): boolean {
  if (pathName === '/api/files/move') return method === 'POST'
  return pathName === '/api/folders' || /^\/api\/folders\/[^/]+(\/files)?$/.test(pathName)
}

const invalidName: FolderReply = {
  status: 400,
  body: { ok: false, code: 'INVALID_FOLDER_NAME', message: `Use a folder name of 1–${MAX_FOLDER_NAME_LENGTH} characters.` },
}
const exists: FolderReply = { status: 409, body: { ok: false, code: 'FOLDER_EXISTS', message: 'A folder with that name already exists.' } }
const notFound: FolderReply = { status: 404, body: { ok: false, code: 'NOT_FOUND', message: 'That folder was not found.' } }

/** Stores throw an error with code FOLDER_EXISTS when the unique index rejects a name. */
function isFolderExists(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'FOLDER_EXISTS'
}

function publicFolder(folder: FolderRecord) {
  return {
    id: folder.id,
    name: folder.name,
    fileCount: folder.fileCount,
    createdAt: folder.createdAt.toISOString(),
    updatedAt: folder.updatedAt.toISOString(),
  }
}

export async function handleFolderRequest(
  method: string,
  pathName: string,
  body: unknown,
  account: FolderAccount,
  store: FolderStore,
): Promise<FolderReply> {
  const { userId, folderId: rootId } = account

  if (pathName === '/api/files/move' && method === 'POST') {
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
    const ids = Array.isArray(record.fileIds) ? record.fileIds : null
    if (!ids || ids.length === 0 || ids.length > MAX_MOVE_FILES || !ids.every((id) => typeof id === 'string' && id.length > 0)) {
      return { status: 400, body: { ok: false, code: 'INVALID_FILES', message: 'Choose the files to move.' } }
    }
    // null means "out of any folder", back to the root.
    const target = record.folderId === null || record.folderId === undefined ? rootId : record.folderId
    if (typeof target !== 'string' || !(await store.owns(userId, rootId, target))) return notFound
    const moved = await store.moveFiles(userId, [...new Set(ids as string[])], target)
    return { status: 200, body: { ok: true, moved, folderId: target } }
  }

  if (pathName === '/api/folders') {
    if (method === 'GET') {
      const folders = await store.list(userId, rootId)
      return { status: 200, body: { ok: true, rootFolderId: rootId, folders: folders.map(publicFolder) } }
    }
    if (method === 'POST') {
      const name = readFolderName(body)
      if (!name) return invalidName
      if (await store.findByName(userId, rootId, name)) return exists
      try {
        return { status: 201, body: { ok: true, folder: publicFolder(await store.create(userId, rootId, name)) } }
      } catch (error) {
        if (isFolderExists(error)) return exists
        throw error
      }
    }
    return { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Not allowed.' } }
  }

  const filesMatch = /^\/api\/folders\/([^/]+)\/files$/.exec(pathName)
  if (filesMatch?.[1]) {
    if (method !== 'GET') return { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Not allowed.' } }
    const id = decodeURIComponent(filesMatch[1])
    if (!(await store.owns(userId, rootId, id))) return notFound
    return { status: 200, body: { ok: true, files: await store.listFiles(userId, id) } }
  }

  const folderMatch = /^\/api\/folders\/([^/]+)$/.exec(pathName)
  const id = folderMatch?.[1] ? decodeURIComponent(folderMatch[1]) : ''
  if (!id || id === rootId) return notFound
  if (method === 'PATCH') {
    const name = readFolderName(body)
    if (!name) return invalidName
    const clash = await store.findByName(userId, rootId, name)
    if (clash && clash.id !== id) return exists
    let folder: FolderRecord | null
    try {
      folder = await store.rename(userId, rootId, id, name)
    } catch (error) {
      if (isFolderExists(error)) return exists
      throw error
    }
    return folder ? { status: 200, body: { ok: true, folder: publicFolder(folder) } } : notFound
  }
  if (method === 'DELETE') {
    const result = await store.remove(userId, rootId, id)
    return result ? { status: 200, body: { ok: true, movedFiles: result.movedFiles } } : notFound
  }
  return { status: 405, body: { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Not allowed.' } }
}
