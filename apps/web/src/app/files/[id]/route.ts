import { deleteDriveFile } from '@/lib/drive-api'

/** JSON form of deleteAction, for the mobile app (same cookie session as the browser). */
export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await context.params
  const result = await deleteDriveFile(id)
  if (!result.ok) return Response.json({ ok: false, message: result.message ?? 'The file was not deleted.' })
  return Response.json({ ok: true, message: 'Deleted.' })
}
