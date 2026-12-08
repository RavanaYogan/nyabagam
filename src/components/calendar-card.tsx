import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import Link from 'next/link';

import { toLocalDate, type LocalDate } from '@/lib/date';
import { isAtLatest, monthTitle, shiftMonth, type Month } from '@/lib/period';

import styles from './calendar-card.module.css';

const WEEK_STARTS_ON = 1;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * This month, as heat rather than as a calendar.
 *
 * The calendar page draws days in their category colours, which answers "what
 * was this month about". The card answers a different question - "how much did
 * I write, and when" - and for that a single colour at four strengths says
 * more than eight hues do at card size. The two are deliberately not the same
 * picture: this one is a summary, and the page is the thing itself.
 *
 * Steps, not a gradient. Four levels can be told apart at 22 pixels and named
 * in a legend; a continuous ramp cannot be read back into a number by anyone.
 */

/** How many entries each level starts at. Read from the top down. */
const LEVELS = [
  { from: 4, className: 'level4', label: '4 or more' },
  { from: 3, className: 'level3', label: '3' },
  { from: 2, className: 'level2', label: '2' },
  { from: 1, className: 'level1', label: '1' },
] as const;

function levelOf(count: number): string | null {
  return LEVELS.find((level) => count >= level.from)?.className ?? null;
}

export function CalendarCard({
  month,
  anchor,
  today,
  countsByDate,
  entriesByDate,
}: {
  month: Month;
  anchor: Date;
  today: LocalDate;
  /** Entries written on each day. The heat. */
  countsByDate: ReadonlyMap<LocalDate, number>;
  /** Date to the uid of an entry on it, so a day can still be opened. */
  entriesByDate: ReadonlyMap<LocalDate, string>;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
    end: endOfWeek(endOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
  });

  const busiest = Math.max(0, ...countsByDate.values());

  return (
    <section className={`card ${styles.card}`} aria-labelledby="calendar-heading">
      {/* The card is the link. The month arrows and the day cells sit above
          it, so they keep going where they went before. */}
      <Link
        href={`/calendar?month=${month}`}
        className={styles.cardLink}
        aria-label={`Open the calendar for ${monthTitle(month)}`}
      />

      <div className={styles.head}>
        <h2 id="calendar-heading" className={styles.heading}>
          Calendar
        </h2>
      </div>

      <p className={`caption muted ${styles.sub}`}>How much you wrote, day by day</p>

      <div className={styles.monthRow}>
        <Link
          href={`/calendar?month=${shiftMonth(month, -1)}`}
          className={styles.step}
          aria-label="Previous month">
          ‹
        </Link>
        <span className={styles.monthName}>{monthTitle(month)}</span>
        {/* A diary has no future, so there is nothing to page forward into. */}
        {isAtLatest(month) ? (
          <span className={styles.step} aria-hidden="true" style={{ opacity: 0.3 }}>
            ›
          </span>
        ) : (
          <Link
            href={`/calendar?month=${shiftMonth(month, 1)}`}
            className={styles.step}
            aria-label="Next month">
            ›
          </Link>
        )}
      </div>

      <div className={styles.days}>
        <div className={styles.weekdays} aria-hidden="true">
          {WEEKDAYS.map((day, index) => (
            <span key={`${day}-${index}`} className="caption muted">
              {day}
            </span>
          ))}
        </div>

        <div className={styles.grid}>
          {days.map((day) => {
            const date = toLocalDate(day);
            const inMonth = isSameMonth(day, anchor);
            const count = countsByDate.get(date) ?? 0;
            const level = levelOf(count);
            const uid = entriesByDate.get(date);
            const future = date > today;

            // Every square says in words what it is. The shade is a summary of
            // this sentence, never a replacement for it.
            const label = `${date} — ${
              count === 0
                ? future
                  ? 'not yet'
                  : 'nothing written'
                : `${count} ${count === 1 ? 'entry' : 'entries'}`
            }`;

            const className = [
              styles.cell,
              level ? styles[level] : '',
              date === today ? styles.today : '',
              !inMonth ? styles.outside : '',
            ]
              .filter(Boolean)
              .join(' ');

            // A day with writing on it opens that writing. A day without is
            // not a dead end to be clicked; it simply is not a link.
            return uid ? (
              <Link key={date} href={`/day/${uid}`} className={className} title={label}>
                <span className={styles.srOnly}>{label}</span>
              </Link>
            ) : (
              <span key={date} className={className} title={label} />
            );
          })}
        </div>
      </div>

      {/* The scale, named. A heatmap without one is a picture of a mood. */}
      <div className={styles.legend}>
        <span className="caption muted">Less</span>
        <span className={`${styles.key} ${styles.level0}`} aria-hidden="true" />
        <span className={`${styles.key} ${styles.level1}`} aria-hidden="true" />
        <span className={`${styles.key} ${styles.level2}`} aria-hidden="true" />
        <span className={`${styles.key} ${styles.level3}`} aria-hidden="true" />
        <span className={`${styles.key} ${styles.level4}`} aria-hidden="true" />
        <span className="caption muted">More</span>
        {busiest > 0 ? (
          <span className={`caption muted ${styles.busiest}`}>
            busiest day {busiest}
          </span>
        ) : null}
      </div>
    </section>
  );
}
