import { useState } from 'react'
import { confirmDelete } from '../lib/confirm'
import type { DriveFile } from '../lib/files'
import { impact } from '../lib/haptics'
import { downloadAndShare } from '../lib/transfer'
import { usePocket } from './pocket'

/** Download and delete for one file at a time, shared by the list and the viewer. */
export function useFileActions() {
  const { client, removeLocal, refresh } = usePocket()
  const [busy, setBusy] = useState<{ id: string; kind: 'download' | 'delete' } | null>(null)
  const [messages, setMessages] = useState<Record<string, string>>({})

  const note = (id: string, message: string) => setMessages((current) => ({ ...current, [id]: message }))

  async function download(file: DriveFile) {
    if (!client || busy) return
    setBusy({ id: file.id, kind: 'download' })
    impact()
    const result = await downloadAndShare(client, file)
    setBusy(null)
    if (!result.ok) note(file.id, result.message ?? 'The file could not be downloaded.')
  }

  async function remove(file: DriveFile): Promise<boolean> {
    if (!client || busy) return false
    if (!(await confirmDelete(file.name))) return false
    setBusy({ id: file.id, kind: 'delete' })
    const result = await client.deleteFile(file.id)
    setBusy(null)
    if (!result.ok) {
      note(file.id, result.message ?? 'The file was not deleted.')
      return false
    }
    impact()
    removeLocal(file.id)
    void refresh()
    return true
  }

  function busyFor(id: string): 'download' | 'delete' | null {
    return busy?.id === id ? busy.kind : null
  }

  return { download, remove, busyFor, messageFor: (id: string) => messages[id] ?? null }
}
