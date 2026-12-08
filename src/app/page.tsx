import { mdiPencilOutline } from '@mdi/js';
import Link from 'next/link';

import { CalendarCard } from '@/components/calendar-card';
import { EntryRow } from '@/components/entry-row';
import { Icon } from '@/components/icon';
import { InsightsCard } from '@/components/insights-card';
import { PeopleCard } from '@/components/people-card';
import { StreakCard } from '@/components/streak-card';
import { TodoCard } from '@/components/todo-card';
import { WakeupCard } from '@/components/wakeup-card';
import { OWNER } from '@/constants/owner';
import { listEntries, listEntriesInRange, listEntryDates } from '@/db/repositories/entries';
import {
  entriesByDay,
  countPeople,
  peopleCanonicals,
  topPeople,
  type DayCount,
  type PersonCount,
} from '@/db/repositories/insights';
import { formatLongDate, toLocalDate, type LocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { currentMonth, monthAnchor, monthTitle, rangeFor } from '@/lib/period';
import { streakDates } from '@/lib/streak';
import { daysOfWeek, lastWeek, thisWeek, weekDates, weekLabel } from '@/lib/week';
import { listTodos } from '@/server/todos';
import { picturedCanonicals } from '@/server/people-pictures';
import { readWakeups } from '@/server/wakeups';
import type { Entry } from '@/types/entry';

import styles from './home.module.css';

// The diary changes on every write, so a cached page would show yesterday.
export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const today = toLocalDate();
  const current = thisWeek(today);
  const previous = lastWeek(today);
  const month = currentMonth();
  const monthRange = rangeFor(month);
  const monthName = monthTitle(month).split(' ')[0];

  let entries: Entry[] = [];
  let dates: LocalDate[] = [];
  let nowCounts: DayCount[] = [];
  let prevCounts: DayCount[] = [];
  let monthEntries: Entry[] = [];
  let people: PersonCount[] = [];
  let peopleTotal = 0;
  let canonicals = new Map<number, string>();
  let loadError: string | null = null;

  // Read off disk, not out of the index: the list is a file in `profile/` and
  // is there to be read even when the database cannot be.
  const todos = listTodos();
  const wakeups = readWakeups();

  try {
    [
      entries,
      dates,
      nowCounts,
      prevCounts,
      monthEntries,
      people,
      peopleTotal,
    ] = await Promise.all([
      listEntries(4),
      listEntryDates(),
      entriesByDay(current),
      entriesByDay(previous),
      listEntriesInRange(monthRange.start, monthRange.end),
      topPeople(10),
      countPeople(),
    ]);
    // The portable key for each face, so the card can find the picture on
    // disk and file a new one under the same name.
    canonicals = await peopleCanonicals(people.map((person) => person.id));
  } catch (error) {
    // A diary that could not be read must never draw as a diary with nothing
    // in it. Those two are the same picture, and the second is frightening
    // when it is wrong.
    loadError = reportLoadFailure('home', error);
  }

  const streak = streakDates(dates, today);
  const week = daysOfWeek(current, today);
  // Every date written, so any day in the week can be checked.
  const written = new Set(dates);
  const todayIndex = week.findIndex((day) => day.isToday);

  // Newest first already, so the first entry on a day is the one a square opens.
  const entriesByDate = new Map<LocalDate, string>();
  // And how many were written on it, which is what the card's heat is.
  const countsByDate = new Map<LocalDate, number>();
  for (const entry of monthEntries) {
    if (!entriesByDate.has(entry.entryDate)) entriesByDate.set(entry.entryDate, entry.uid);
    countsByDate.set(entry.entryDate, (countsByDate.get(entry.entryDate) ?? 0) + 1);
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <p className="caption muted">{formatLongDate(today)}</p>
        <h1 className={styles.greeting}>
          Hello {OWNER} <span aria-hidden="true">👋</span>
        </h1>
      </header>

      {loadError ? (
        <div className={`card ${styles.failure}`} role="alert">
          <p className="label">Could not read the index</p>
          <p className="caption secondary">{loadError}</p>
          <p className="caption muted">
            Nothing you wrote is affected. Your entries are files in <code>diary/</code>; Storage
            can rebuild the index from them.
          </p>
        </div>
      ) : null}

      <Link href="/write" className={styles.write}>
        <span className={styles.writeText}>
          <span className={styles.writeTitle}>What happened today?</span>
          <span className="caption">Write it down before it goes</span>
        </span>
        {/* A pen, not an arrow. An arrow says "through here"; this goes to a
            blank page, and the pen is what you are being handed. */}
        <span className={styles.writeGo} aria-hidden="true">
          <Icon path={mdiPencilOutline} size={22} />
        </span>
      </Link>

      <div className={styles.cards}>
        <StreakCard
          streak={streak.length}
          week={week}
          written={written}
          days={dates.length}
        />

        <InsightsCard
          thisWeekDates={weekDates(current)}
          lastWeekDates={weekDates(previous)}
          thisWeekCounts={nowCounts}
          lastWeekCounts={prevCounts}
          thisWeekLabel={weekLabel(current, today)}
          lastWeekLabel={weekLabel(previous, today)}
          todayIndex={todayIndex}
          month={month}
          monthName={monthName}
        />

        <CalendarCard
          month={month}
          anchor={monthAnchor(month)}
          today={today}
          countsByDate={countsByDate}
          entriesByDate={entriesByDate}
        />

        <WakeupCard log={wakeups} today={today} week={week} />

        <TodoCard todos={todos} />

        <PeopleCard
          people={people}
          total={peopleTotal}
          canonicals={canonicals}
          pictured={picturedCanonicals(canonicals.values())}
        />
      </div>

      <section aria-labelledby="recent">
        <div className={styles.sectionHead}>
          <h2 id="recent" className={styles.recentHeading}>
            Recent
          </h2>
          {entries.length > 0 ? (
            <Link href="/timeline" className={`label ${styles.allEntries}`}>
              All entries →
            </Link>
          ) : null}
        </div>

        {entries.length === 0 && !loadError ? (
          <p className="secondary">Nothing written yet. The first entry is the hard one.</p>
        ) : (
          <ul className={styles.list}>
            {entries.map((entry) => (
              <EntryRow key={entry.uid} entry={entry} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
