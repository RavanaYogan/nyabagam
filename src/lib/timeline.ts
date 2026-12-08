import type { Entry } from '@/types/entry';

/**
 * One day, one row.
 *
 * A day gets written in more than one sitting - you open the page again after
 * dinner and type what happened since - and each sitting is its own entry
 * file. That is right on disk and wrong on a timeline, where three rows dated
 * the same Thursday read as three Thursdays.
 *
 * So the rule is: once a day has been summarised, the summarised entry is the
 * day, and the rest of that date is not listed again. Until then every sitting
 * is shown, because nothing has yet claimed to be the account of that day and
 * hiding a paragraph nobody has read would be hiding writing.
 */
export function collapseByDay(entries: Entry[]): Entry[] {
  const byDate = new Map<string, Entry[]>();

  for (const entry of entries) {
    const day = byDate.get(entry.entryDate);
    if (day) day.push(entry);
    else byDate.set(entry.entryDate, [entry]);
  }

  const out: Entry[] = [];
  for (const day of byDate.values()) {
    const summarized = day.filter((entry) => entry.processingStatus === 'ready');

    if (summarized.length === 0) {
      // Nothing on this date has been read yet, so every sitting stands.
      out.push(...day);
      continue;
    }

    // The newest summary is the account of the day. Older ones were true of a
    // shorter version of it.
    out.push(newest(summarized));
  }

  // Back into the order they came in, which is the order the caller sorted by.
  const rank = new Map(entries.map((entry, index) => [entry.uid, index]));
  return out.sort((a, b) => (rank.get(a.uid) ?? 0) - (rank.get(b.uid) ?? 0));
}

function newest(entries: Entry[]): Entry {
  return entries.reduce((latest, entry) =>
    entry.updatedAt > latest.updatedAt ? entry : latest,
  );
}

/** How many entries a day has, for the row to say it stands for more than one. */
export function countByDay(entries: Entry[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const entry of entries) {
    counts.set(entry.entryDate, (counts.get(entry.entryDate) ?? 0) + 1);
  }
  return counts;
}

export type DuplicateDay = {
  date: string;
  entries: Entry[];
  /** How many of them have been read by the model. */
  summarized: number;
};

/**
 * The days that were written in more than one sitting.
 *
 * Not a fault to be cleaned up - two files for one day is what happens when
 * you come back to a day after dinner, and both are real writing. It is worth
 * seeing, though, because the timeline collapses them once a day has been
 * summarised, and a screen about what is on disk should not hide what is on
 * disk.
 */
export function duplicateDays(entries: Entry[]): DuplicateDay[] {
  const byDate = new Map<string, Entry[]>();
  for (const entry of entries) {
    const day = byDate.get(entry.entryDate);
    if (day) day.push(entry);
    else byDate.set(entry.entryDate, [entry]);
  }

  return [...byDate.entries()]
    .filter(([, day]) => day.length > 1)
    .map(([date, day]) => ({
      date,
      entries: day,
      summarized: day.filter((entry) => entry.processingStatus === 'ready').length,
    }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
