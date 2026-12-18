import 'server-only';

import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inHome } from '@/server/home';

/**
 * A face for each person in the diary.
 *
 * Kept beside your own picture in `profile/`, for the same reasons: it is
 * something you chose rather than something derived from `diary/`, so the
 * index can be deleted and rebuilt without losing it.
 *
 * Filed under the person's CANONICAL name, not their row id. Ids are local to
 * one machine - the same diary indexed on another gets different ones - and a
 * folder of pictures that points at the wrong people after a sync would be
 * worse than no pictures at all.
 */

const PEOPLE_DIR = inHome('profile', 'people');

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

/**
 * A canonical name is already lowercase and trimmed, but it can hold spaces
 * and apostrophes, and it arrives here from the database rather than from a
 * literal. Anything that is not a letter, a digit or a dash becomes a dash, so
 * no name can ever name a path.
 */
function fileKey(canonical: string): string {
  const key = canonical
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return key.length > 0 ? key : 'unnamed';
}

export type StoredPicture = { bytes: Buffer; contentType: string };

export function readPersonPicture(canonical: string): StoredPicture | null {
  if (!existsSync(PEOPLE_DIR)) return null;

  const key = fileKey(canonical);
  for (const name of readdirSync(PEOPLE_DIR)) {
    if (path.parse(name).name !== key) continue;
    const contentType = EXTENSIONS[path.extname(name).toLowerCase()];
    if (!contentType) continue;
    return { bytes: readFileSync(path.join(PEOPLE_DIR, name)), contentType };
  }
  return null;
}

/** Every person who has one, so a list can draw them all without a stat each. */
export function peopleWithPictures(): Set<string> {
  if (!existsSync(PEOPLE_DIR)) return new Set();
  return new Set(
    readdirSync(PEOPLE_DIR)
      .filter((name) => EXTENSIONS[path.extname(name).toLowerCase()])
      .map((name) => path.parse(name).name),
  );
}

export function hasPersonPicture(canonical: string): boolean {
  return peopleWithPictures().has(fileKey(canonical));
}

/** Replaces whatever was there, extension and all. */
export function writePersonPicture(canonical: string, bytes: Buffer, mimeType: string): void {
  const extension = TYPES[mimeType];
  if (!extension) throw new Error(`Not an image this app can serve: ${mimeType}`);

  mkdirSync(PEOPLE_DIR, { recursive: true });
  removePersonPicture(canonical);
  writeFileSync(path.join(/* turbopackIgnore: true */ PEOPLE_DIR, `${fileKey(canonical)}${extension}`), bytes);
}

export function removePersonPicture(canonical: string): void {
  if (!existsSync(PEOPLE_DIR)) return;

  const key = fileKey(canonical);
  for (const name of readdirSync(PEOPLE_DIR)) {
    if (path.parse(name).name === key) unlinkSync(path.join(PEOPLE_DIR, name));
  }
}

/** The key a URL uses, so the route and the writer agree on one spelling. */
export { fileKey as pictureKey };

/**
 * Which of these people have a picture.
 *
 * Takes canonical names and gives canonical names back, so callers never have
 * to know that the files are named by a sanitised key. One directory read for
 * a whole list rather than a stat per face.
 */
export function picturedCanonicals(canonicals: Iterable<string>): Set<string> {
  const keys = peopleWithPictures();
  const found = new Set<string>();

  for (const canonical of canonicals) {
    if (keys.has(fileKey(canonical))) found.add(canonical);
  }
  return found;
}
