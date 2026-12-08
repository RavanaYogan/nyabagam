import 'server-only';

import { getDatabase } from '@/db/database';

/** Open vocabulary, model-proposed, no colour. Tags filter; categories colour. */

export async function listTagNames(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.all<{ name: string }>('SELECT name FROM tags ORDER BY name');
  return rows.map((row) => row.name);
}

export async function listTagsForEntry(entryId: number): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.all<{ name: string }>(
    `SELECT t.name FROM entry_tags et
     JOIN tags t ON t.id = et.tag_id
     WHERE et.entry_id = ? ORDER BY t.name`,
    entryId,
  );
  return rows.map((row) => row.name);
}

/** Replaces an entry's tags. Names are normalised so casing never forks one. */
export async function setEntryTags(entryId: number, names: string[]): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const cleaned = [...new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean))];

  await db.transaction(async () => {
    await db.run('DELETE FROM entry_tags WHERE entry_id = ?', entryId);
    for (const name of cleaned) {
      await db.run('INSERT OR IGNORE INTO tags (name, created_at) VALUES (?, ?)', name, now);
      const tag = await db.first<{ id: number }>('SELECT id FROM tags WHERE name = ?', name);
      if (tag) {
        await db.run(
          'INSERT OR IGNORE INTO entry_tags (entry_id, tag_id) VALUES (?, ?)',
          entryId,
          tag.id,
        );
      }
    }
  });
}
