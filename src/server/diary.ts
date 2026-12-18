import 'server-only';

import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';

import { CATEGORIES } from '@/constants/categories';
import { EXPENSE_CATEGORIES } from '@/constants/expenses';
import type { EventRecord, ExtractedEvent } from '@/db/repositories/events';
import type { Entry } from '@/types/entry';
import { inHome } from '@/server/home';

/**
 * The diary itself.
 *
 * One file per entry: the body is what was written, the frontmatter is
 * everything derived from it. These files are the source of truth and the
 * database is an index over them - so a file can be edited by hand, moved
 * between machines by git, and read in ten years by anything that opens text.
 *
 * Derived data lives here too, rather than only in the index. Re-deriving it
 * costs model calls, and a fresh clone that had to re-summarise a year of
 * diary before it could show anything would be a worse backup than a text
 * file.
 */

export const DIARY_DIR = inHome('diary');

/** A date and a time that sorts, which is exactly the uid. */
function fileFor(uid: string): string {
  return path.join(DIARY_DIR, `${uid}.md`);
}

// ---------------------------------------------------------------------------
// Frontmatter shape
// ---------------------------------------------------------------------------
// Parsed with zod rather than trusted. These files are hand-editable by
// design, and an entry whose date became "sometime last week" must fail
// loudly at the boundary instead of reaching a query that silently matches
// nothing (docs/lessons.md, 8).

const LOCAL_DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'must be YYYY-MM-DD');

const EventFront = z.object({
  action: z.string(),
  category: z.enum(CATEGORIES),
  amount: z.number().nullable().default(null),
  direction: z.enum(['spent', 'received']).nullable().default(null),
  expense: z.enum(EXPENSE_CATEGORIES).nullable().default(null),
  currency: z.string().nullable().default(null),
  date: LOCAL_DATE,
  dateStated: z.boolean().default(false),
  time: z.string().nullable().default(null),
  timeGranularity: z.enum(['exact', 'period', 'none']).default('none'),
  period: z.enum(['morning', 'afternoon', 'evening', 'night']).nullable().default(null),
  source: z.string(),
  confidence: z.number().nullable().default(null),
  entity: z.string().nullable().default(null),
  entityType: z
    .enum(['person', 'place', 'vehicle', 'object', 'project', 'organization', 'activity', 'animal'])
    .nullable()
    .default(null),
  verified: z.boolean().default(false),
});

const Front = z.object({
  id: z.string().min(1),
  date: LOCAL_DATE,
  title: z.string().nullable().default(null),
  summary: z.string().nullable().default(null),
  status: z.enum(['draft', 'saved', 'deleted']).default('saved'),
  processing: z.enum(['idle', 'queued', 'summarizing', 'ready', 'failed']).default('idle'),
  tags: z.array(z.string()).default([]),
  /**
   * What was built that day, from a "Task:" line, in the order written.
   *
   * Defaulted rather than required: every entry written before this existed
   * has no such key, and a missing one must read as "no tasks" rather than
   * failing the file. A parse error here would take a real entry out of the
   * index over a field it was never asked to have.
   */
  tasks: z.array(z.string()).default([]),
  /**
   * The people this entry named with `@`, as they were written.
   *
   * Recorded here as well as in the sentence, because a name of two words
   * cannot be read back out of the text alone - "@Ravana Yogan" and "@Ravana
   * Yogan" are the same characters whether Yogan is a surname or the next
   * word, and only the list that was chosen from knows which. Rebuilding the
   * index from files alone would otherwise file half a person.
   *
   * Defaulted, like tasks: every entry written before this existed has no such
   * key, and a missing one means "nobody was named", not a broken file.
   */
  mentions: z.array(z.string()).default([]),
  suggestedTitles: z.array(z.string()).default([]),
  events: z.array(EventFront).default([]),
  model: z.string().nullable().default(null),
  promptVersion: z.string().nullable().default(null),
  created: z.string(),
  updated: z.string(),
});

export type DiaryFile = {
  front: z.infer<typeof Front>;
  body: string;
};

// ---------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function parseEntryFile(contents: string, source: string): DiaryFile {
  const match = FRONTMATTER.exec(contents);
  if (!match) throw new Error(`${source}: no frontmatter block.`);

  const parsed = Front.safeParse(parseYaml(match[1]));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(`${source}: ${first.path.join('.') || 'frontmatter'} ${first.message}`);
  }

  return { front: parsed.data, body: contents.slice(match[0].length).trim() };
}

/**
 * An entry's filename is its uid: a date, a time, and an optional suffix for
 * the rare second entry in the same minute.
 *
 * Matched rather than accepting every `.md`, so a README, a note to self or
 * anything else a person reasonably puts in this folder is left alone instead
 * of being reported as a broken entry every time the index is built.
 */
const ENTRY_FILE = /^\d{8}-\d{4}(-\d+)?\.md$/;

export function listEntryFiles(): string[] {
  if (!existsSync(DIARY_DIR)) return [];
  return readdirSync(DIARY_DIR)
    .filter((name) => ENTRY_FILE.test(name))
    .sort()
    .map((name) => path.join(DIARY_DIR, name));
}

export type ReadResult = { files: DiaryFile[]; failed: { file: string; reason: string }[] };

/**
 * Every entry on disk. One unreadable file does not stop the rest: the others
 * are still the diary, and the failures are returned so they can be shown
 * rather than swallowed.
 */
export function readDiary(): ReadResult {
  const files: DiaryFile[] = [];
  const failed: { file: string; reason: string }[] = [];

  for (const file of listEntryFiles()) {
    try {
      files.push(parseEntryFile(readFileSync(file, 'utf8'), path.basename(file)));
    } catch (error) {
      failed.push({
        file: path.basename(file),
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return { files, failed };
}

// ---------------------------------------------------------------------------
// Writing
// ---------------------------------------------------------------------------

/**
 * Writes the entry out. Called after every change, because the file is the
 * record - an entry that exists only in the index is one `rm -rf .data` from
 * being gone.
 */
export function writeEntryFile(
  entry: Entry,
  events: EventRecord[] = [],
  tags: string[] = [],
  tasks: string[] = [],
  mentions: string[] = [],
): void {
  mkdirSync(DIARY_DIR, { recursive: true });

  const front: z.infer<typeof Front> = {
    id: entry.uid,
    date: entry.entryDate,
    title: entry.title,
    summary: entry.summary,
    status: entry.status,
    processing: entry.processingStatus,
    tags,
    tasks,
    mentions,
    suggestedTitles: entry.suggestedTitles,
    events: events.map((event) => ({
      action: event.action,
      category: event.category,
      amount: event.amount,
      direction: event.amountDirection,
      expense: event.expenseCategory,
      currency: event.currency,
      date: event.eventDate,
      dateStated: event.eventDateStated,
      time: event.timeValue,
      timeGranularity: event.timeGranularity,
      period: event.period,
      source: event.sourceText,
      confidence: null,
      entity: event.entityName,
      entityType: null,
      verified: event.isUserVerified,
    })),
    model: entry.extractionModel,
    promptVersion: entry.promptVersion,
    created: entry.createdAt,
    updated: entry.updatedAt,
  };

  // `lineWidth: 0` keeps a long source_text on one line. Wrapped YAML is
  // still valid, but it turns a one-word correction into a multi-line diff.
  const yaml = stringifyYaml(front, { lineWidth: 0 });
  writeFileSync(fileFor(entry.uid), `---\n${yaml}---\n\n${entry.rawText.trim()}\n`, 'utf8');
}

/**
 * Removes the file. Only ever called for a purge from the trash - an ordinary
 * delete is soft and rewrites the file with `status: deleted`, so the writing
 * is still there and still recoverable by hand.
 */
export function removeEntryFile(uid: string): void {
  const file = fileFor(uid);
  if (existsSync(file)) unlinkSync(file);
}

/** What the importer and the indexer both need: the file as extraction shape. */
export function toExtractedEvents(file: DiaryFile): ExtractedEvent[] {
  return file.front.events.map((event) => ({
    action: event.action,
    category: event.category,
    amount: event.amount,
    amountDirection: event.direction,
    expenseCategory: event.expense,
    currency: event.currency,
    eventDate: event.date,
    eventDateStated: event.dateStated,
    timeValue: event.time,
    timeGranularity: event.timeGranularity,
    period: event.period,
    sourceText: event.source,
    confidence: event.confidence,
    entityName: event.entity,
    entityType: event.entityType,
  }));
}

export type DiaryStats = {
  files: number;
  bytes: number;
  /** Newest first, so the most recent writing is at the top. */
  entries: { uid: string; bytes: number; modified: string }[];
  unreadable: { file: string; reason: string }[];
};

/**
 * What is actually on disk.
 *
 * Read from the files rather than from the index, deliberately - this is the
 * screen you open when you want to know the diary is really there, and
 * answering it from the derived copy would be answering a different question.
 */
export function diaryStats(): DiaryStats {
  const { failed } = readDiary();
  const entries: DiaryStats['entries'] = [];
  let bytes = 0;

  for (const file of listEntryFiles()) {
    try {
      const info = statSync(file);
      bytes += info.size;
      entries.push({
        uid: path.basename(file, '.md'),
        bytes: info.size,
        modified: info.mtime.toISOString(),
      });
    } catch {
      // Listed a moment ago and gone now. It simply is not counted.
    }
  }

  entries.sort((a, b) => (a.uid < b.uid ? 1 : -1));
  return { files: entries.length, bytes, entries, unreadable: failed };
}
