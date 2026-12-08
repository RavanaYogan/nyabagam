import { readPersonPicture } from '@/server/people-pictures';

/**
 * A person's picture.
 *
 * Keyed by the canonical name rather than a row id, so the same URL means the
 * same person on any machine that has this diary. Never cached, for the same
 * reason your own picture is not: you change it and expect to see it change.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ key: string }> },
): Promise<Response> {
  const { key } = await params;
  const picture = readPersonPicture(decodeURIComponent(key));

  // Not an error. Most people will never have one, and the page draws a
  // figure when the image does not load.
  if (!picture) return new Response(null, { status: 404 });

  return new Response(new Uint8Array(picture.bytes), {
    headers: {
      'Content-Type': picture.contentType,
      'Cache-Control': 'no-store, must-revalidate',
    },
  });
}
