import { Directory, File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import type { PocketClient, Result } from './api'
import { SIGNED_OUT_MESSAGE, parseUploadResult } from './api'
import type { DriveFile, PickedFile } from './files'

/** Uploads one picked file as raw bytes straight to the gateway (same body the web sends). */
export async function uploadPicked(
  client: PocketClient,
  picked: PickedFile,
  onProgress?: (bytesSent: number, totalBytes: number) => void,
): Promise<Result<DriveFile>> {
  const request = client.uploadRequest(picked.name)
  try {
    const result = await new File(picked.uri).upload(request.url, {
      headers: request.headers,
      httpMethod: 'POST',
      onProgress: onProgress ? ({ bytesSent, totalBytes }) => onProgress(bytesSent, totalBytes) : undefined,
    })
    if (await client.noteResponse(result.status, result.body)) return { ok: false, message: SIGNED_OUT_MESSAGE }
    return parseUploadResult(result.status, result.body)
  } catch {
    return { ok: false, message: 'The file was not saved.' }
  }
}

/** Downloads to the app cache, then opens the system share sheet so it can be saved anywhere. */
export async function downloadAndShare(client: PocketClient, file: DriveFile): Promise<Result<null>> {
  try {
    const dir = new Directory(Paths.cache, 'downloads', file.id)
    dir.create({ intermediates: true, idempotent: true })
    const dest = new File(dir, file.name)
    const saved = await File.downloadFileAsync(client.fileUrl(file.id, 'download'), dest, {
      headers: client.authHeaders(),
      idempotent: true,
    })
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(saved.uri, { mimeType: file.mimeType, dialogTitle: file.name })
    }
    return { ok: true, data: null, message: 'Downloaded.' }
  } catch {
    return { ok: false, message: 'The file could not be downloaded.' }
  }
}
