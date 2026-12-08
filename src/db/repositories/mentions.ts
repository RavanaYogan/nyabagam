import 'server-only';

import { getDatabase } from '@/db/database';
import { resolveEntity } from '@/db/repositories/entities';
import { findMentions } from '@/lib/mentions';

/**
 * Who an entry named with `@`.
 *
 * Derived from the entry's own text every time it is written or re-indexed, so
 * it is never a second copy of anything: delete `.data/`, rebuild, and the same
 * mentions come back out of the same sentences. That is what lets this table
 * exist at all under the rule that the files are the truth.
 */

/** Every person already known, longest names first, for the picker and the parser. */
export async function listPersonNames(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.all<{ name: string }>(
    `SELECT name FROM entities WHERE type = 'person' ORDER BY last_seen_at DESC`,
  );
  return rows.map((row) => row.name);
}

/**
 * Re-reads an entry's mentions from its text.
 *
 * Replaces rather than adds: a name deleted from the writing must leave the
 * index too, or the People card keeps someone in your life because they were
 * once in a draft.
 *
 * Every name resolves through the same function events use, so "@amma" and an
 * extracted "Amma" are one person rather than two rows that never meet.
 */
export async function setEntryMentions(
  entryId: number,
  text: string,
  stated?: readonly string[],
): Promise<number> {
  const db = await getDatabase();
  // A list the file already carries is better than anything parsing can
  // recover: it is what was actually chosen, two-word names and all.
  const known = await listPersonNames();
  const names =
    stated && stated.length > 0 ? findMentions(text, [...stated, ...known]) : findMentions(text, known);

  await db.run('DELETE FROM entry_mentions WHERE entry_id = ?', entryId);

  for (const name of names) {
    // A person, stated. This is the one place an entity's type is not a guess:
    // `@` in a diary means a person, because that is what it is for.
    const entityId = await resolveEntity(name, 'person');
    await db.run(
      'INSERT OR IGNORE INTO entry_mentions (entry_id, entity_id, surface) VALUES (?, ?, ?)',
      entryId,
      entityId,
      name,
    );
  }

  return names.length;
}

/** The names an entry mentions, as they were written. */
export async function listMentionsForEntry(entryId: number): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.all<{ surface: string }>(
    'SELECT surface FROM entry_mentions WHERE entry_id = ? ORDER BY rowid',
    entryId,
  );
  return rows.map((row) => row.surface);
}
