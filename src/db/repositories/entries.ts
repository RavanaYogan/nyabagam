import 'server-only';

import { getDatabase } from '@/db/database';
import type { LocalDate } from '@/lib/date';
import type { Entry, EntryStatus, ProcessingStatus } from '@/types/entry';

type EntryRow = {
  id: number;
  uid: string;
  entry_date: string;
  raw_text: string;
  cleaned_text: string | null;
  title: string | null;
  summary: string | null;
  status: string;
  processing_status: string;
  processing_attempts: number;
  processing_error: string | null;
  suggested_titles: string | null;
  prompt_version: string | null;
  extraction_model: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT = `
  id, uid, entry_date, raw_text, cleaned_text, title, summary,
  status, processing_status, processing_attempts, processing_error,
  suggested_titles, prompt_version, extraction_model, processed_at,
  created_at, updated_at
`;

/** Anything outside the enum is a value the database should not have held. */
function narrow<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

const STATUSES: readonly EntryStatus[] = ['draft', 'saved', 'deleted'];
const PROCESSING: readonly ProcessingStatus[] = [
  'idle',
  'queued',
  'summarizing',
  'ready',
  'failed',
];

function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    uid: row.uid,
    entryDate: row.entry_date,
    rawText: row.raw_text,
    cleanedText: row.cleaned_text,
    title: row.title,
    summary: row.summary,
    status: narrow(row.status, STATUSES, 'saved'),
    processingStatus: narrow(row.processing_status, PROCESSING, 'idle'),
    processingAttempts: row.processing_attempts,
    processingError: row.processing_error,
    suggestedTitles: row.suggested_titles
      ? (JSON.parse(row.suggested_titles) as string[])
      : [],
    promptVersion: row.prompt_version,
    extractionModel: row.extraction_model,
    processedAt: row.processed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createEntry(input: {
  uid: string;
  entryDate: LocalDate;
  rawText: string;
}): Promise<Entry> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const result = await db.run(
    `INSERT INTO entries (uid, entry_date, raw_text, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)`,
    input.uid,
    input.entryDate,
    input.rawText,
    now,
    now,
  );

  const created = await getEntryById(result.lastInsertRowId);
  if (!created) throw new Error('Entry was inserted but could not be read back.');
  return created;
}

export async function getEntryById(id: number): Promise<Entry | null> {
  const db = await getDatabase();
  const row = await db.first<EntryRow>(`SELECT ${SELECT} FROM entries WHERE id = ?`, id);
  return row ? toEntry(row) : null;
}

/** How a route addresses an entry, because the uid is what survives a sync. */
export async function getEntryByUid(uid: string): Promise<Entry | null> {
  const db = await getDatabase();
  const row = await db.first<EntryRow>(`SELECT ${SELECT} FROM entries WHERE uid = ?`, uid);
  return row ? toEntry(row) : null;
}

/** Every uid on file, so a new one can be minted without colliding. */
export async function listUids(): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.all<{ uid: string }>('SELECT uid FROM entries');
  return new Set(rows.map((row) => row.uid));
}

/**
 * Newest first. `created_at` breaks the tie because several entries per day
 * are allowed and `entry_date` alone leaves their order undefined.
 */
export async function listEntries(limit?: number): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.all<EntryRow>(
    `SELECT ${SELECT} FROM entries
     WHERE status != 'deleted'
     ORDER BY entry_date DESC, created_at DESC
     ${limit === undefined ? '' : 'LIMIT ?'}`,
    ...(limit === undefined ? [] : [limit]),
  );
  return rows.map(toEntry);
}

/** Inclusive both ends. Drives the calendar and its agenda. */
export async function listEntriesInRange(start: LocalDate, end: LocalDate): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.all<EntryRow>(
    `SELECT ${SELECT} FROM entries
     WHERE entry_date BETWEEN ? AND ? AND status != 'deleted'
     ORDER BY entry_date DESC, created_at DESC`,
    start,
    end,
  );
  return rows.map(toEntry);
}

/** Every distinct day still carrying an entry, newest first. Feeds the streak. */
export async function listEntryDates(): Promise<LocalDate[]> {
  const db = await getDatabase();
  const rows = await db.all<{ entry_date: string }>(
    `SELECT DISTINCT entry_date FROM entries
     WHERE status != 'deleted' ORDER BY entry_date DESC`,
  );
  return rows.map((row) => row.entry_date);
}

/**
 * Renames an entry.
 *
 * An empty string stores NULL rather than a blank title, which is what makes
 * clearing it different from setting it to nothing: `applyExtraction` fills a
 * NULL title from the model and leaves a chosen one alone, so clearing hands
 * the naming back rather than freezing an empty heading in place.
 */
export async function updateEntryTitle(id: number, title: string): Promise<void> {
  const db = await getDatabase();
  const value = title.trim();
  await db.run(
    'UPDATE entries SET title = ?, updated_at = ? WHERE id = ?',
    value.length > 0 ? value : null,
    new Date().toISOString(),
    id,
  );
}

export async function updateEntryText(id: number, rawText: string): Promise<void> {
  const db = await getDatabase();
  await db.run(
    'UPDATE entries SET raw_text = ?, updated_at = ? WHERE id = ?',
    rawText,
    new Date().toISOString(),
    id,
  );
}

/**
 * Moves an entry to another day.
 *
 * The events are why this is a repository function rather than one UPDATE: an
 * event the writer gave no day of its own is stamped with the entry's date, so
 * those must follow it or the calendar shows the writing on one day and what
 * happened on another.
 *
 * Only events that were never given a day of their own move. `"last Sunday"`
 * was dated that way because someone said so, and dragging it along would
 * overwrite what they wrote - which `event_date_stated` now records exactly,
 * rather than being inferred by comparing it against the old date.
 */
export async function updateEntryDate(id: number, entryDate: LocalDate): Promise<void> {
  const db = await getDatabase();
  const current = await db.first<{ entry_date: string }>(
    'SELECT entry_date FROM entries WHERE id = ?',
    id,
  );
  if (!current || current.entry_date === entryDate) return;

  const now = new Date().toISOString();
  await db.transaction(async () => {
    await db.run(
      'UPDATE entries SET entry_date = ?, updated_at = ? WHERE id = ?',
      entryDate,
      now,
      id,
    );
    await db.run(
      'UPDATE events SET event_date = ? WHERE entry_id = ? AND event_date_stated = 0',
      entryDate,
      id,
    );
  });
}

export async function setProcessingStatus(
  id: number,
  status: ProcessingStatus,
  error: string | null = null,
): Promise<void> {
  const db = await getDatabase();
  await db.run(
    `UPDATE entries SET processing_status = ?, processing_error = ?, updated_at = ?
     WHERE id = ?`,
    status,
    error,
    new Date().toISOString(),
    id,
  );
}

/**
 * Writes what the model produced. The first suggested title is applied
 * immediately when the entry has none, so nobody is blocked choosing one; the
 * rest are kept. `COALESCE` means a title already chosen is never overwritten.
 */
export async function applyExtraction(
  id: number,
  result: {
    titles: string[];
    summary: string;
    cleanedText: string;
    model: string;
    promptVersion: string;
  },
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.run(
    `UPDATE entries
        SET title = COALESCE(title, ?), summary = ?, cleaned_text = ?,
            suggested_titles = ?, extraction_model = ?, prompt_version = ?,
            processed_at = ?, processing_status = 'ready', processing_error = NULL,
            updated_at = ?
      WHERE id = ?`,
    result.titles[0] ?? null,
    result.summary,
    result.cleanedText,
    JSON.stringify(result.titles),
    result.model,
    result.promptVersion,
    now,
    now,
    id,
  );
}

/**
 * Everything that has never produced a summary, oldest first.
 *
 * `ready` is the only status meaning the work is done. `idle` was never
 * summarized and `failed` did not land, and until they do they are invisible
 * to insights, to semantic search and to any question leaning on events - so a
 * diary can look empty of patterns while being full of writing.
 */
export async function listUnsummarized(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.all<EntryRow>(
    `SELECT ${SELECT} FROM entries
     WHERE status != 'deleted' AND processing_status IN ('idle', 'failed')
     ORDER BY created_at ASC`,
  );
  return rows.map(toEntry);
}

export async function countUnsummarized(): Promise<number> {
  const db = await getDatabase();
  const row = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total FROM entries
     WHERE status != 'deleted' AND processing_status IN ('idle', 'failed')`,
  );
  return row?.total ?? 0;
}

/**
 * Soft delete: the row survives so the action stays undoable. Because nothing
 * is removed, `ON DELETE CASCADE` never fires, so the children are cleared by
 * hand - leaving them would orphan events that retrieval would still answer
 * from.
 */
export async function deleteEntry(id: number): Promise<void> {
  const db = await getDatabase();
  await db.transaction(async () => {
    await db.run('DELETE FROM events WHERE entry_id = ?', id);
    await db.run('DELETE FROM embeddings WHERE entry_id = ?', id);
    await db.run('DELETE FROM entry_tags WHERE entry_id = ?', id);
    await db.run(
      `UPDATE entries SET status = 'deleted', updated_at = ? WHERE id = ?`,
      new Date().toISOString(),
      id,
    );
  });
}

/** The trash. Every other list filters deleted rows out. */
export async function listDeleted(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.all<EntryRow>(
    `SELECT ${SELECT} FROM entries WHERE status = 'deleted' ORDER BY updated_at DESC`,
  );
  return rows.map(toEntry);
}

/**
 * Undo. Only the writing comes back: the events, tags and vector were removed
 * rather than soft deleted, so leaving `processing_status` at `ready` would
 * claim a structure that no longer exists.
 */
export async function restoreEntry(id: number): Promise<void> {
  const db = await getDatabase();
  await db.run(
    `UPDATE entries
        SET status = 'saved', processing_status = 'idle',
            processing_attempts = 0, processing_error = NULL, updated_at = ?
      WHERE id = ? AND status = 'deleted'`,
    new Date().toISOString(),
    id,
  );
}
