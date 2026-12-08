
import { EntryRow } from '@/components/entry-row';
import { CategoryLegend, MonthGrid } from '@/components/month-grid';
import { MonthNav } from '@/components/month-nav';
import type { Category } from '@/constants/categories';
import { listEntriesInRange } from '@/db/repositories/entries';
import { firstEntryDate, listDayCategories } from '@/db/repositories/insights';
import { toLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { clampMonth, earliestMonth, monthAnchor, rangeFor, toMonth } from '@/lib/period';
import type { Entry } from '@/types/entry';

import styles from './calendar.module.css';

export const dynamic = 'force-dynamic';

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const earliest = earliestMonth(await firstEntryDate());
  const month = clampMonth(toMonth((await searchParams).month), earliest);
  const range = rangeFor(month);
  const today = toLocalDate();

  let entries: Entry[] = [];
  let days: { date: string; category: Category }[] = [];
  let loadError: string | null = null;

  try {
    [entries, days] = await Promise.all([
      listEntriesInRange(range.start, range.end),
      listDayCategories(range),
    ]);
  } catch (error) {
    loadError = reportLoadFailure('calendar', error);
  }

  // Newest first already, so the first entry on a day is the one a dot opens.
  const entriesByDate = new Map<string, string>();
  for (const entry of entries) {
    if (!entriesByDate.has(entry.entryDate)) entriesByDate.set(entry.entryDate, entry.uid);
  }
  const categoryByDate = new Map(days.map((day) => [day.date, day.category]));

  // Only the categories actually on the grid, so the legend never names a
  // colour that is not drawn.
  const drawn = [...new Set(days.map((day) => day.category))].sort();

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <h1 className="display">Calendar</h1>
        <MonthNav month={month} base="/calendar" earliest={earliest} />
      </header>

      {loadError ? (
        <p className={styles.bad} role="alert">{loadError}</p>
      ) : (
        <>
          {/* Held to a readable width. Stretched across the whole shell the
              columns drift far enough apart that a week stops reading as a
              row. */}
          <div className={`box ${styles.month}`}>
            <MonthGrid
              anchor={monthAnchor(month)}
              today={today}
              entriesByDate={entriesByDate}
              categoryByDate={categoryByDate}
            />
            <CategoryLegend categories={drawn} />
          </div>

          <section className={styles.agenda}>
            {entries.length === 0 ? (
              <p className="secondary">Nothing written this month.</p>
            ) : (
              <ul className={styles.list}>
                {entries.map((entry) => <EntryRow key={entry.uid} entry={entry} />)}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
