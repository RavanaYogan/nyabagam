import 'server-only';

import { getDatabase } from '@/db/database';
import {
  applyExtraction,
  getEntryByUid,
  listUnsummarized,
  setProcessingStatus,
} from '@/db/repositories/entries';
import { resolveEntity } from '@/db/repositories/entities';
import { listEventsForEntry, replaceEventsForEntry } from '@/db/repositories/events';
import { listMentionsForEntry } from '@/db/repositories/mentions';
import { listTasksForEntry, setEntryTasks } from '@/db/repositories/entry-tasks';
import { listTagNames, listTagsForEntry, setEntryTags } from '@/db/repositories/tags';
import { ExtractionError, extractEntry, hasApiKey } from '@/server/ai/extract';
import { writeEntryFile } from '@/server/diary';
import type { Entry } from '@/types/entry';

/**
 * Turning a paragraph into structure.
 *
 * Order matters and is not incidental: events and tags land BEFORE the entry
 * is marked ready, so `ready` never describes an entry whose structure is half
 * written. The file is rewritten last, once the row is final, because the file
 * is the record and it should never hold a state the database disagreed with.
 *
 * Serial by design. One entry at a time, oldest first - a diary has no need to
 * summarise four things at once, and a queue that does is a queue that can
 * half-finish four things at once.
 */

export type SummaryOutcome =
  | { ok: true; uid: string; events: number; tags: number; tasks: number }
  | { ok: false; uid: string; reason: string; retryable: boolean };

async function logAttempt(
  entryId: number,
  message: string,
  retryable: boolean,
): Promise<number> {
  const db = await getDatabase();
  await db.run(
    'UPDATE entries SET processing_attempts = processing_attempts + 1 WHERE id = ?',
    entryId,
  );
  const row = await db.first<{ processing_attempts: number }>(
    'SELECT processing_attempts FROM entries WHERE id = ?',
    entryId,
  );
  const attempt = row?.processing_attempts ?? 1;

  // `processing_error` keeps only the last message; this keeps the trail, and
  // it is the only place the reason survives for someone to read later.
  await db.run(
    'INSERT INTO processing_log (entry_id, attempt, message, retryable, created_at) VALUES (?, ?, ?, ?, ?)',
    entryId,
    attempt,
    message,
    retryable ? 1 : 0,
    new Date().toISOString(),
  );
  return attempt;
}

/** Re-reads the row and flushes it to disk. The file is the record. */
async function persist(uid: string): Promise<void> {
  const entry = await getEntryByUid(uid);
  if (!entry) return;
  const [events, tags, tasks, mentions] = await Promise.all([
    listEventsForEntry(entry.id),
    listTagsForEntry(entry.id),
    listTasksForEntry(entry.id),
    // Carried through, not re-derived: a summary rewrites the file, and
    // leaving this out would quietly drop the people you named from it.
    listMentionsForEntry(entry.id),
  ]);
  writeEntryFile(entry, events, tags, tasks, mentions);
}

async function summarizeOne(entry: Entry): Promise<SummaryOutcome> {
  await setProcessingStatus(entry.id, 'summarizing');

  try {
    const knownTags = await listTagNames();
    const result = await extractEntry({
      rawText: entry.rawText,
      entryDate: entry.entryDate,
      knownTags,
    });

    await replaceEventsForEntry(entry.id, result.events, resolveEntity);
    await setEntryTags(entry.id, result.tags);
    await setEntryTasks(entry.id, result.tasks);
    await applyExtraction(entry.id, {
      titles: result.titles,
      summary: result.summary,
      cleanedText: result.cleanedText,
      model: result.model,
      promptVersion: result.promptVersion,
    });

    await persist(entry.uid);
    return {
      ok: true,
      uid: entry.uid,
      events: result.events.length,
      tags: result.tags.length,
      tasks: result.tasks.length,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const retryable = error instanceof ExtractionError ? error.retryable : false;

    await logAttempt(entry.id, reason, retryable);
    await setProcessingStatus(entry.id, 'failed', reason);
    await persist(entry.uid);

    // Deliberately not rethrown. A failed summary costs the entry nothing -
    // the writing is already saved and already on disk, and this is a derived
    // layer failing to build, not a loss.
    return { ok: false, uid: entry.uid, reason, retryable };
  }
}

export async function summarizeEntry(uid: string): Promise<SummaryOutcome> {
  const entry = await getEntryByUid(uid);
  if (!entry) return { ok: false, uid, reason: 'No such entry.', retryable: false };
  if (!hasApiKey()) {
    return {
      ok: false,
      uid,
      reason: 'No GEMINI_API_KEY set, so there is nothing to summarise with.',
      retryable: false,
    };
  }
  return summarizeOne(entry);
}

export type SyncOutcome = {
  /** Entries that had no summary when this started. */
  attempted: number;
  summarized: number;
  failed: number;
  /** The first reason something failed, so the UI can say more than a count. */
  firstError: string | null;
};

/**
 * Brings the derived half of the diary up to date.
 *
 * An entry with no summary has no events, so it is absent from anything built
 * on them - and nothing about the diary says so. The writing looks complete
 * because it is; everything on top of it quietly is not.
 */
export async function summarizeAll(): Promise<SyncOutcome> {
  if (!hasApiKey()) {
    return {
      attempted: 0,
      summarized: 0,
      failed: 0,
      firstError: 'No GEMINI_API_KEY set, so there is nothing to summarise with.',
    };
  }

  const pending = await listUnsummarized();
  let summarized = 0;
  let failed = 0;
  let firstError: string | null = null;

  for (const entry of pending) {
    const outcome = await summarizeOne(entry);
    if (outcome.ok) {
      summarized += 1;
    } else {
      failed += 1;
      firstError ??= outcome.reason;
    }
  }

  return { attempted: pending.length, summarized, failed, firstError };
}
