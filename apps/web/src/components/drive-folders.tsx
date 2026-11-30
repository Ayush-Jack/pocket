'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createFolderAction, deleteFolderAction, moveFilesAction, renameFolderAction } from '@/app/actions'
import type { DriveFolder } from '@/lib/drive-api'

export const MAX_FOLDER_NAME = 64

const folderTints = ['var(--accent)', 'var(--lilac)', 'var(--mint)', 'var(--peach)']

function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z" strokeLinejoin="round" />
    </svg>
  )
}

function NameForm({
  initial,
  submitLabel,
  pendingLabel,
  onSubmit,
  onCancel,
}: {
  initial: string
  submitLabel: string
  pendingLabel: string
  onSubmit: (name: string) => Promise<{ ok: boolean; message: string }>
  onCancel: () => void
}) {
  const [name, setName] = useState(initial)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const trimmed = name.trim()

  return (
    <form
      className="flex w-full flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault()
        if (!trimmed || pending) return
        setPending(true)
        setError(null)
        void onSubmit(trimmed).then((result) => {
          setPending(false)
          if (!result.ok) setError(result.message)
        })
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          autoFocus
          value={name}
          maxLength={MAX_FOLDER_NAME}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onCancel()
          }}
          aria-label="Folder name"
          placeholder="Folder name"
          className="clay-well-sm min-w-0 flex-1 px-4 py-2.5 text-sm outline-none"
        />
        <button type="submit" disabled={!trimmed || pending} className="clay-pill clay-press bg-[var(--accent)] px-4 py-2 text-sm font-medium disabled:opacity-60">
          {pending ? pendingLabel : submitLabel}
        </button>
        <button type="button" onClick={onCancel} className="clay-pill clay-press bg-[var(--clay)] px-4 py-2 text-sm">
          Cancel
        </button>
      </div>
      {error ? <p className="text-sm text-[var(--muted)]" role="alert">{error}</p> : null}
    </form>
  )
}

/** Folder cards plus "New folder", shown on All files. */
export function FolderStrip({ folders }: { folders: DriveFolder[] }) {
  const router = useRouter()
  const [creating, setCreating] = useState(false)

  return (
    <section data-drive-rise="" className="clay flex flex-col gap-3 p-4 sm:p-5" aria-label="Folders">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-[family-name:var(--font-display)] text-xl font-medium">Folders</h2>
        {!creating ? (
          <button type="button" onClick={() => setCreating(true)} className="clay-pill clay-press bg-[var(--accent)] px-3.5 py-2 text-sm font-medium">
            + New folder
          </button>
        ) : null}
      </div>
      {creating ? (
        <NameForm
          initial=""
          submitLabel="Create"
          pendingLabel="Creating…"
          onCancel={() => setCreating(false)}
          onSubmit={async (name) => {
            const result = await createFolderAction(name)
            if (result.ok) {
              setCreating(false)
              router.refresh()
            }
            return result
          }}
        />
      ) : null}
      {folders.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">No folders yet. Create one to group files from any device.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {folders.map((folder, index) => (
            <li key={folder.id}>
              <Link
                href={`/drive?folder=${encodeURIComponent(folder.id)}`}
                className="clay-pill clay-press flex w-full min-w-0 items-center gap-3 px-3.5 py-3"
                style={{ background: folderTints[index % folderTints.length] }}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--clay)] text-[var(--ink)]">
                  <FolderIcon />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{folder.name}</span>
                  <span className="block font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
                    {folder.fileCount === 1 ? '1 file' : `${folder.fileCount} files`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Breadcrumb plus rename / delete for the open folder. */
export function FolderToolbar({ folder }: { folder: DriveFolder }) {
  const router = useRouter()
  const [renaming, setRenaming] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 font-[family-name:var(--font-mono)] text-xs text-[var(--muted)]">
          <Link href="/drive" className="hover:text-[var(--ink)]">All files</Link>
          <span aria-hidden="true">/</span>
          <span className="truncate text-[var(--ink)]">{folder.name}</span>
        </nav>
        {!renaming ? (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setRenaming(true)} className="clay-pill clay-press bg-[var(--clay)] px-3 py-1.5 text-sm">
              Rename
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                const note = folder.fileCount > 0 ? ` Its ${folder.fileCount} file${folder.fileCount === 1 ? '' : 's'} will move back to My Drive.` : ''
                if (!window.confirm(`Delete the folder “${folder.name}”?${note} Nothing is deleted from Telegram.`)) return
                setDeleting(true)
                void deleteFolderAction(folder.id).then((result) => {
                  setDeleting(false)
                  setMessage(result.message)
                  if (result.ok) router.push('/drive')
                })
              }}
              className="clay-pill clay-press bg-[var(--peach)] px-3 py-1.5 text-sm disabled:opacity-60"
            >
              {deleting ? 'Deleting…' : 'Delete folder'}
            </button>
          </div>
        ) : null}
      </div>
      {renaming ? (
        <NameForm
          initial={folder.name}
          submitLabel="Save"
          pendingLabel="Saving…"
          onCancel={() => setRenaming(false)}
          onSubmit={async (name) => {
            const result = await renameFolderAction(folder.id, name)
            if (result.ok) {
              setRenaming(false)
              router.refresh()
            }
            return result
          }}
        />
      ) : null}
      {message ? <p className="text-sm text-[var(--muted)]">{message}</p> : null}
    </div>
  )
}

/** "Move to" select for one file. The root option takes it out of any folder. */
export function MoveToFolder({
  fileId,
  currentFolderId,
  rootFolderId,
  folders,
  onMoved,
}: {
  fileId: string
  currentFolderId: string | null
  rootFolderId: string
  folders: DriveFolder[]
  onMoved?: (message: string) => void
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  if (folders.length === 0) return null
  const current = currentFolderId && folders.some((folder) => folder.id === currentFolderId) ? currentFolderId : rootFolderId

  return (
    <label className="clay-pill flex items-center gap-1.5 bg-[var(--clay)] py-1 pl-3 pr-1 text-sm">
      <span className="text-[var(--muted)]">{pending ? 'Moving…' : 'Folder'}</span>
      <select
        aria-label="Move to folder"
        disabled={pending}
        value={current}
        onChange={(event) => {
          const target = event.target.value
          setPending(true)
          void moveFilesAction([fileId], target === rootFolderId ? null : target).then((result) => {
            setPending(false)
            onMoved?.(result.message)
            if (result.ok) router.refresh()
          })
        }}
        className="max-w-[10rem] truncate rounded-full bg-[var(--field)] px-2 py-1 text-sm outline-none"
      >
        <option value={rootFolderId}>No folder</option>
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {folder.name}
          </option>
        ))}
      </select>
    </label>
  )
}
