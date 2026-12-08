import { mdiBedOutline, mdiWeatherSunny } from '@mdi/js';
import Link from 'next/link';

import { Icon } from '@/components/icon';
import { formatMonthYear, fromLocalDate, toLocalDate } from '@/lib/date';
import {
  averageWakeup,
  formatClock,
  isOnTime,
  longestWakeupStreak,
  minutesOf,
  onTimeRate,
  wakeupRange,
  wakeupStreak,
} from '@/lib/wakeup';
import { readWakeups, type Wakeup } from '@/server/wakeups';

import styles from './wakeup.module.css';

export const dynamic = 'force-dynamic';

/** Newest first, split where the month changes. The log is already sorted. */
function groupByMonth(days: Wakeup[]) {
  const groups: { month: string; days: Wakeup[] }[] = [];
  for (const day of days) {
    const month = formatMonthYear(fromLocalDate(day.date));
    const last = groups[groups.length - 1];
    if (last && last.month === month) last.days.push(day);
    else groups.push({ month, days: [day] });
  }
  return groups;
}

/**
 * Every morning you have logged.
 *
 * The card on the home page is a glance - this week, and the run you are on.
 * This is the record behind it: every date, every time, and whether it beat
 * the target you had set. Nothing here is computed differently from the card;
 * it is the same log read at length.
 */
export default async function WakeupPage() {
  const today = toLocalDate();
  const log = readWakeups();

  const streak = wakeupStreak(log.days, log.target, today);
  const longest = longestWakeupStreak(log.days, log.target);
  const rate = onTimeRate(log.days, log.target);
  const averageAll = averageWakeup(log.days);
  const averageRecent = averageWakeup(log.days.slice(0, 30));
  const range = wakeupRange(log.days);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="display">Mornings</h1>
          <p className="caption muted">
            {log.days.length} {log.days.length === 1 ? 'morning' : 'mornings'} logged · target{' '}
            {formatClock(log.target)}
          </p>
        </div>

        <Link href="/" className={`label ${styles.back}`}>
          ← Home
        </Link>
      </header>

      {log.days.length === 0 ? (
        <p className="secondary">
          Nothing logged yet. Set today&rsquo;s time on the home page, or write the hour into an
          entry &mdash; &ldquo;woke up at 5.40&rdquo; &mdash; and a sync will read it from there.
        </p>
      ) : (
        <>
          <section className={styles.metrics} aria-label="Metrics">
            <div className={`box ${styles.metric}`}>
              <span className="caption muted">Current streak</span>
              <span className={styles.figure}>{streak.length}</span>
              <span className="caption muted">
                {streak.length === 1 ? 'morning' : 'mornings'} on time
              </span>
            </div>

            <div className={`box ${styles.metric}`}>
              <span className="caption muted">Longest run</span>
              <span className={styles.figure}>{longest}</span>
              {/* A record, not a state: it does not end because this morning
                  has not happened yet. */}
              <span className="caption muted">best there has been</span>
            </div>

            <div className={`box ${styles.metric}`}>
              <span className="caption muted">On time</span>
              <span className={styles.figure}>{rate ?? 0}%</span>
              <span className="caption muted">of {log.days.length} logged</span>
            </div>

            <div className={`box ${styles.metric}`}>
              <span className="caption muted">Average, last 30</span>
              <span className={styles.figure}>
                {averageRecent ? formatClock(averageRecent) : '—'}
              </span>
              <span className="caption muted">
                {averageAll ? `${formatClock(averageAll)} all time` : 'nothing to compare'}
              </span>
            </div>
          </section>

          {range ? (
            <p className={`caption muted ${styles.range}`}>
              Earliest {formatClock(range.earliest)} · latest {formatClock(range.latest)}
            </p>
          ) : null}

          {groupByMonth(log.days).map((group) => (
            <section key={group.month} aria-labelledby={group.month}>
              <h2 id={group.month} className={`label muted ${styles.month}`}>
                {group.month}
              </h2>

              <ul className={styles.list}>
                {group.days.map((day) => {
                  const onTime = isOnTime(day.time, log.target);
                  // How far off the target it was, in words rather than as a
                  // colour. "Late" with no amount is a scolding; "18 minutes"
                  // is a fact.
                  const drift = Math.abs(minutesOf(day.time) - minutesOf(log.target));

                  return (
                    <li key={day.date} className={`box ${styles.row}`}>
                      <span className={`${styles.mark} ${onTime ? styles.onTime : styles.late}`}>
                        <Icon path={onTime ? mdiWeatherSunny : mdiBedOutline} size={16} />
                      </span>

                      <span className={styles.when}>
                        <span className={styles.date}>{longDate(day.date)}</span>
                        <span className="caption muted">
                          {day.source === 'diary' ? 'read from your entry' : 'logged by you'}
                        </span>
                      </span>

                      <span className={styles.time}>{formatClock(day.time)}</span>

                      <span className={`caption ${onTime ? styles.good : styles.bad}`}>
                        {drift === 0
                          ? 'exactly on target'
                          : `${drift} min ${onTime ? 'early' : 'late'}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

/** `2026-09-19` as `Sat 19`. The month is already the heading above it. */
function longDate(date: string): string {
  return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric' }).format(
    fromLocalDate(date),
  );
}
