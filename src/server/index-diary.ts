import 'server-only';

import { getDatabase } from '@/db/database';
import { resolveEntity } from '@/db/repositories/entities';
import { replaceEventsForEntry } from '@/db/repositories/events';
import { setEntryTasks } from '@/db/repositories/entry-tasks';
import { setEntryMentions } from '@/db/repositories/mentions';
import { setEntryTags } from '@/db/repositories/tags';
import { statSync } from 'node:fs';

import { listEntryFiles, readDiary, type DiaryFile, toExtractedEvents } from '@/server/diary';

/**
 * Rebuilds the index from the diary.
 *
 * This is what makes `.data/` disposable, and therefore what makes every other
 * safety rule in this project affordable. If the database is corrupt, behind
 * the code, or simply missing, the answer is always to run this - never to ask
 * anyone to delete something they wrote.
 *
 * Cheap enough to run on demand: a few hundred entries is a few hundred
 * inserts, and the model is never called.
 */

export type IndexOutcome = {
  indexed: number;
  /** Rows dropped because their file is gone. */
  pruned: number;
  /** Files that could not be parsed. Reported, never silently skipped. */
  failed: { file: string; reason: string }[];
};

/**
 * A summary that was running when the process stopped is not still running.
 *
 * `summarizing` is the one processing state nothing can leave on its own: it
 * is set before the model call and cleared after it, so a server killed in
 * between leaves the entry claiming to be busy forever. Both
 * `listUnsummarized` and the count beside the sync button look only for `idle`
 * and `failed`, so such an entry can never be picked up again - it simply
 * stops being summarized, quietly, with nothing on screen to say why.
 *
 * Indexing is the moment we know no run is in flight, so it is where the claim
 * expires.
 */
function settled(processing: DiaryFile['front']['processing']): DiaryFile['front']['processing'] {
  return processing === 'summarizing' ? 'idle' : processing;
}

async function insert(file: DiaryFile): Promise<void> {
  const db = await getDatabase();
  const { front, body } = file;
  const processing = settled(front.processing);

  const existing = await db.first<{ id: number }>('SELECT id FROM entries WHERE uid = ?', front.id);

  let entryId: number;
  if (existing) {
    entryId = existing.id;
    await db.run(
      `UPDATE entries
          SET entry_date = ?, raw_text = ?, title = ?, summary = ?, status = ?,
              processing_status = ?, suggested_titles = ?, extraction_model = ?,
              prompt_version = ?, updated_at = ?
        WHERE id = ?`,
      front.date,
      body,
      front.title,
      front.summary,
      front.status,
      processing,
      JSON.stringify(front.suggestedTitles),
      front.model,
      front.promptVersion,
      front.updated,
      entryId,
    );
  } else {
    const created = await db.run(
      `INSERT INTO entries (uid, entry_date, raw_text, title, summary, status,
                            processing_status, suggested_titles, extraction_model,
                            prompt_version, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      front.id,
      front.date,
      body,
      front.title,
      front.summary,
      front.status,
      processing,
      JSON.stringify(front.suggestedTitles),
      front.model,
      front.promptVersion,
      front.created,
      front.updated,
    );
    entryId = created.lastInsertRowId;
  }

  // The file is authoritative, so its events replace whatever the index holds
  // - including rows marked verified, because a correction was written back to
  // the file when it was made. Deleting them by hand here is what would lose it.
  await db.run('DELETE FROM events WHERE entry_id = ?', entryId);
  await replaceEventsForEntry(entryId, toExtractedEvents(file), resolveEntity);
  await setEntryTags(entryId, front.tags);
  await setEntryTasks(entryId, front.tasks);
  // The file's own list first, because a two-word name cannot be told from a
  // name followed by a word by reading the sentence. Falling back to the text
  // is what keeps entries written before this key existed - and any file edited
  // by hand - from losing the people in them.
  await setEntryMentions(entryId, body, front.mentions);
}

export async function rebuildIndex(): Promise<IndexOutcome> {
  const db = await getDatabase();
  const { files, failed } = readDiary();

  for (const file of files) {
    await insert(file);
  }

  // A file that is gone must take its row with it, or the index keeps
  // answering from an entry that no longer exists - and the diary and what the
  // app shows quietly disagree.
  //
  // Rows for files that failed to PARSE are deliberately kept: that file is
  // still on disk and still the writing, and dropping the row because a
  // frontmatter key was mistyped would make a small syntax error look like a
  // lost entry.
  const known = new Set(files.map((file) => file.front.id));
  const unreadable = new Set(failed.map((failure) => failure.file.replace(/\.md$/, '')));
  const rows = await db.all<{ id: number; uid: string }>('SELECT id, uid FROM entries');

  let pruned = 0;
  for (const row of rows) {
    if (known.has(row.uid) || unreadable.has(row.uid)) continue;
    await db.run('DELETE FROM entries WHERE id = ?', row.id);
    pruned += 1;
  }

  return { indexed: files.length, pruned, failed };
}

/**
 * A cheap fingerprint of the diary: how many entry files there are and the
 * newest modification time among them.
 *
 * One `readdir` and a `stat` each, no file read. That is what makes it
 * affordable to check on every request rather than once at boot.
 */
function fingerprint(): string {
  let newest = 0;
  const files = listEntryFiles();
  for (const file of files) {
    try {
      const at = statSync(file).mtimeMs;
      if (at > newest) newest = at;
    } catch {
      // Removed between listing and stat. The count already changed, so the
      // fingerprint differs anyway.
    }
  }
  return `${files.length}:${newest}`;
}

let indexed: string | null = null;
let running: Promise<IndexOutcome> | null = null;

/**
 * Brings the index up to date, and does nothing when it already is.
 *
 * Checked per request rather than once per boot, deliberately. The files are
 * the truth, and they change behind the server's back all the time: a `git
 * pull` brings a month of entries, an editor fixes a typo, another machine
 * writes one. Indexing only at startup meant those existed on disk and
 * nowhere else until someone thought to restart - the diary and what the app
 * showed silently disagreed, which is the failure this whole arrangement is
 * meant to prevent.
 */
export function ensureIndexed(): Promise<IndexOutcome> {
  const current = fingerprint();
  if (indexed === current) return Promise.resolve(EMPTY);

  // Two requests arriving together must not both rebuild.
  running ??= rebuildIndex()
    .then((outcome) => {
      if (outcome.indexed > 0 || outcome.pruned > 0) {
        console.log(`[diary] indexed ${outcome.indexed}, pruned ${outcome.pruned}`);
      }
      for (const failure of outcome.failed) {
        console.warn(`[diary] could not read ${failure.file}: ${failure.reason}`);
      }
      // Taken after the rebuild, not before: a file written while it ran is
      // then seen as newer and picked up next time rather than missed.
      indexed = fingerprint();
      return outcome;
    })
    .finally(() => {
      running = null;
    });

  return running;
}

const EMPTY: IndexOutcome = { indexed: 0, pruned: 0, failed: [] };

/** Forces the next `ensureIndexed` to do the work, whatever the files say. */
export function invalidateIndex(): void {
  indexed = null;
}
