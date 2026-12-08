import { EntryRow } from '@/components/entry-row';
import { SyncButton } from '@/components/sync-button';
import { countUnsummarized, listEntries } from '@/db/repositories/entries';
import { formatMonthYear, fromLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { collapseByDay, countByDay } from '@/lib/timeline';
import type { Entry } from '@/types/entry';

import styles from './timeline.module.css';

export const dynamic = 'force-dynamic';

/**
 * Newest first, split where the month changes. SQL already ordered them, so
 * this only has to notice the boundary rather than sort a second time.
 */
function groupByMonth(entries: Entry[]) {
  const groups: { month: string; entries: Entry[] }[] = [];
  for (const entry of entries) {
    const month = formatMonthYear(fromLocalDate(entry.entryDate));
    const last = groups[groups.length - 1];
    if (last && last.month === month) last.entries.push(entry);
    else groups.push({ month, entries: [entry] });
  }
  return groups;
}

export default async function TimelinePage() {
  let entries: Entry[] = [];
  let pending = 0;
  let loadError: string | null = null;

  try {
    [entries, pending] = await Promise.all([listEntries(), countUnsummarized()]);
  } catch (error) {
    loadError = reportLoadFailure('timeline', error);
  }

  // One row per day once the day has been summarised; every sitting until
  // then. The count is taken before collapsing, so a row can say how many
  // sittings it stands for.
  const sittings = countByDay(entries);
  const shown = collapseByDay(entries);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="display">Timeline</h1>
          <p className="caption muted">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'} ·{' '}
            {sittings.size} {sittings.size === 1 ? 'day' : 'days'}
          </p>
        </div>

        <SyncButton pending={pending} />
      </header>

      {loadError ? (
        <div className={styles.failure} role="alert">
          <p className="label">Could not read the index</p>
          <p className="caption secondary">{loadError}</p>
        </div>
      ) : null}

      {entries.length === 0 && !loadError ? (
        <p className="secondary">Nothing written yet.</p>
      ) : (
        groupByMonth(shown).map((group) => (
          <section key={group.month} aria-labelledby={group.month}>
            <h2 id={group.month} className={`label muted ${styles.month}`}>{group.month}</h2>
            <ul className={styles.list}>
              {group.entries.map((entry) => (
                <EntryRow
                  key={entry.uid}
                  entry={entry}
                  actions
                  sittings={sittings.get(entry.entryDate) ?? 1}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  );
}
