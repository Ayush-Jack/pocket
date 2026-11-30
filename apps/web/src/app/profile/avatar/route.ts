import { profilePhoto } from '@/lib/drive-api'

/** The signed-in user's profile photo. The page adds ?v=<avatarVersion> so a new photo is fetched. */
export async function GET(): Promise<Response> {
  const upstream = await profilePhoto()
  const type = upstream.headers.get('content-type') ?? ''
  if (!upstream.ok || !type.startsWith('image/')) {
    return new Response('No profile photo.', { status: upstream.ok ? 404 : upstream.status })
  }
  return new Response(upstream.body, {
    status: 200,
    headers: { 'content-type': type, 'cache-control': 'private, max-age=86400' },
  })
}
