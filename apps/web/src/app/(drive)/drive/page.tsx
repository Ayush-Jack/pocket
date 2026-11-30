import { DriveBoard } from '@/components/drive-board'
import { getAccount, listDriveFiles, listDriveFolders } from '@/lib/drive-api'

export default async function DrivePage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; folder?: string }>
}) {
  const { view, folder } = await searchParams
  const [account, files, folders] = await Promise.all([getAccount(), listDriveFiles(), listDriveFolders()])
  if (!account.ok || !account.data || !files.ok || !files.data) {
    return (
      <p className="font-[family-name:var(--font-body)] text-lg" role="alert">
        {account.message ?? files.message ?? 'The drive could not be loaded.'}
      </p>
    )
  }

    // Folders are optional: if they fail to load, the drive still shows every file.
  return (
    <DriveBoard
      account={account.data}
      files={files.data}
      view={view ?? 'all'}
      folders={folders.ok ? folders.data?.folders : []}
      folder={folder ?? null}
    />
  )
}
