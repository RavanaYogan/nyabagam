import 'server-only';

import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inHome } from '@/server/home';

/**
 * Your picture.
 *
 * Kept in `profile/` beside `diary/` rather than in `public/`: `public/` is
 * copied once when the app is built, so a picture written there after a build
 * is never served. This one is read from disk on request, which is what makes
 * "change it and see it change" true.
 *
 * It is also not in `.data/`. That directory is an index and is safe to
 * delete at any time; a picture you chose is not derived from anything and
 * would not come back.
 */

const PROFILE_DIR = inHome('profile');
const BASENAME = 'avatar';

/**
 * What a browser will actually draw, and nothing else. An upload is a file
 * from outside the app, and the list of types it may be is decided here
 * rather than by whatever the file calls itself.
 */
const TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const EXTENSIONS: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

export type StoredAvatar = { bytes: Buffer; contentType: string };

/** The picture on disk, or null when none has been chosen. */
export function readAvatar(): StoredAvatar | null {
  if (!existsSync(PROFILE_DIR)) return null;

  for (const name of readdirSync(PROFILE_DIR)) {
    if (!name.startsWith(`${BASENAME}.`)) continue;
    const contentType = EXTENSIONS[path.extname(name).toLowerCase()];
    if (!contentType) continue;
    return { bytes: readFileSync(path.join(PROFILE_DIR, name)), contentType };
  }
  return null;
}

/** Whether there is one, without reading the whole file to find out. */
export function hasAvatar(): boolean {
  if (!existsSync(PROFILE_DIR)) return false;
  return readdirSync(PROFILE_DIR).some(
    (name) => name.startsWith(`${BASENAME}.`) && EXTENSIONS[path.extname(name).toLowerCase()],
  );
}

/**
 * Replaces whatever was there.
 *
 * The old file is removed first rather than overwritten, because the new one
 * may have a different extension and two avatars on disk would leave which
 * one is yours up to directory order.
 */
export function writeAvatar(bytes: Buffer, mimeType: string): void {
  const extension = TYPES[mimeType];
  // No size limit. The file is written to this machine and read back from
  // it; there is no upload to pay for and no one else to protect from it.
  if (!extension) throw new Error(`Not an image this app can serve: ${mimeType}`);

  mkdirSync(PROFILE_DIR, { recursive: true });
  removeAvatar();
  writeFileSync(path.join(PROFILE_DIR, `${BASENAME}${extension}`), bytes);
}

/** Back to the initial. */
export function removeAvatar(): void {
  if (!existsSync(PROFILE_DIR)) return;

  for (const name of readdirSync(PROFILE_DIR)) {
    if (name.startsWith(`${BASENAME}.`)) unlinkSync(path.join(PROFILE_DIR, name));
  }
}
