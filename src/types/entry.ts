import type { LocalDate } from '@/lib/date';

export type EntryStatus = 'draft' | 'saved' | 'deleted';

/** What the model is doing, which is a different question from whether the entry exists. */
export type ProcessingStatus = 'idle' | 'queued' | 'summarizing' | 'ready' | 'failed';

export type Entry = {
  /** Local rowid. Joins and FTS use this; it means nothing on another machine. */
  id: number;
  /** The portable identity, written into the entry's file. Routes use this. */
  uid: string;
  entryDate: LocalDate;
  rawText: string;
  cleanedText: string | null;
  title: string | null;
  summary: string | null;
  status: EntryStatus;
  processingStatus: ProcessingStatus;
  processingAttempts: number;
  processingError: string | null;
  suggestedTitles: string[];
  promptVersion: string | null;
  extractionModel: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

/**
 * A uid is the entry's date and the minute it was started: sortable, readable,
 * and safe to mint on two machines that cannot see each other. An autoincrement
 * integer is none of those things once the diary is synced through git.
 *
 * The seconds are deliberately dropped. A uid appears in a filename and in a
 * URL, and minute resolution is enough to separate entries written by a person.
 * The suffix handles the rest.
 */
export function newUid(date: Date = new Date(), taken: ReadonlySet<string> = new Set()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  const base =
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}`;

  if (!taken.has(base)) return base;
  // Two entries in the same minute. Rare, but a collision here would silently
  // overwrite a file, so it is handled rather than assumed away.
  for (let suffix = 2; suffix < 100; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  throw new Error(`Could not mint a unique id for ${base}.`);
}
