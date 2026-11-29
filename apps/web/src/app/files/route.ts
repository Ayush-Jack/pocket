import { getAccount, listDriveFiles } from '@/lib/drive-api'

export const dynamic = 'force-dynamic'

/** JSON form of the drive page data, for the mobile app (same cookie session as the browser). */
export async function GET(): Promise<Response> {
  const [account, files] = await Promise.all([getAccount(), listDriveFiles()])
  if (!account.ok || !account.data || !files.ok || !files.data) {
    return Response.json({ ok: false, message: account.message ?? files.message ?? 'The drive could not be loaded.' })
  }
  return Response.json({ ok: true, account: account.data, files: files.data })
}
