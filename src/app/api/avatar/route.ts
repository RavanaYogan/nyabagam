import { readAvatar } from '@/server/profile';

/**
 * Your picture, served from `profile/`.
 *
 * Never cached. Route handlers are uncached by default, so nothing here opts
 * in; the header is for the browser, which would otherwise keep showing the
 * old face until it felt like asking again.
 */
export async function GET(): Promise<Response> {
  const avatar = readAvatar();

  // Not an error. Having no picture is the ordinary state, and the navigation
  // bar draws your initial when the image does not load.
  if (!avatar) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(avatar.bytes), {
    headers: {
      'Content-Type': avatar.contentType,
      'Cache-Control': 'no-store, must-revalidate',
    },
  });
}
