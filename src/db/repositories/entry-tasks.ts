import 'server-only';

import { getDatabase } from '@/db/database';
import type { LocalDate } from '@/lib/date';

/**
 * What was built on a day.
 *
 * Kept apart from `events` because it is a different kind of fact. An event
 * has an entity, often an amount, sometimes a time. A task has none of those -
 * it is a line of work, in the writer's own words, in the order they wrote it.
 */

export async function listTasksForEntry(entryId: number): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.all<{ text: string }>(
    'SELECT text FROM entry_tasks WHERE entry_id = ? ORDER BY position',
    entryId,
  );
  return rows.map((row) => row.text);
}

/** Replaces an entry's tasks. Order is preserved; blanks and repeats are not. */
export async function setEntryTasks(entryId: number, tasks: string[]): Promise<void> {
  const db = await getDatabase();
  const cleaned: string[] = [];
  const seen = new Set<string>();

  for (const task of tasks) {
    const text = task.trim();
    if (text.length === 0) continue;
    // Case-insensitive, because the same line written twice in one day is a
    // duplicate however it was capitalised.
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(text);
  }

  await db.transaction(async () => {
    await db.run('DELETE FROM entry_tasks WHERE entry_id = ?', entryId);
    for (const [position, text] of cleaned.entries()) {
      await db.run(
        'INSERT INTO entry_tasks (entry_id, position, text) VALUES (?, ?, ?)',
        entryId,
        position,
        text,
      );
    }
  });
}

export type TaskLine = { entryUid: string; date: LocalDate; text: string };

/** Everything built in a period, newest first. The work log. */
export async function listTasks(range: { start: LocalDate; end: LocalDate }): Promise<TaskLine[]> {
  const db = await getDatabase();
  return db.all<TaskLine>(
    `SELECT en.uid AS entryUid, en.entry_date AS date, t.text
       FROM entry_tasks t
       JOIN entries en ON en.id = t.entry_id
      WHERE en.status != 'deleted' AND en.entry_date BETWEEN ? AND ?
      ORDER BY en.entry_date DESC, t.position ASC`,
    range.start,
    range.end,
  );
}

/** How many separate things were built. A COUNT, which is why this is a table. */
export async function countTasks(range: { start: LocalDate; end: LocalDate }): Promise<number> {
  const db = await getDatabase();
  const row = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total
       FROM entry_tasks t JOIN entries en ON en.id = t.entry_id
      WHERE en.status != 'deleted' AND en.entry_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );
  return row?.total ?? 0;
}

/** Days that had any build work at all, for a streak of shipping. */
export async function daysWithTasks(range: { start: LocalDate; end: LocalDate }): Promise<number> {
  const db = await getDatabase();
  const row = await db.first<{ total: number }>(
    `SELECT COUNT(DISTINCT en.entry_date) AS total
       FROM entry_tasks t JOIN entries en ON en.id = t.entry_id
      WHERE en.status != 'deleted' AND en.entry_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );
  return row?.total ?? 0;
}
