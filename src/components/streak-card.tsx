import { DayStrip } from '@/components/day-strip';
import { Flame } from '@/components/flame';
import type { LocalDate } from '@/lib/date';
import { OWNER_FIRST_NAME } from '@/constants/owner';
import type { WeekDay } from '@/lib/week';

import styles from './streak-card.module.css';

/**
 * The streak, as a run of days rather than a number on its own.
 *
 * The ring and the flame are the headline; the week under it is the evidence.
 * A number by itself invites the question "which days?", and the strip answers
 * it without being asked.
 *
 * A day that has not happened is drawn plain, never as one you failed to
 * write. There is a real difference between a day you skipped and a day that
 * is still ahead, and only one of them is worth feeling anything about.
 */
export function StreakCard({
  streak,
  week,
  written,
  days,
}: {
  streak: number;
  /** This week, Monday first. Seven days, which is what fits and what reads. */
  week: WeekDay[];
  /** Every date with writing on it, so any day in the week can be checked. */
  written: ReadonlySet<LocalDate>;
  /** Days written altogether, for the line under the strip. */
  days: number;
}) {
  return (
    <section className={`card ${styles.card}`} aria-labelledby="streak-heading">
      <div className={styles.ring}>
        <Flame size={72} id="streak-flame" />
      </div>

      <p className={styles.count}>{streak}</p>
      <h2 id="streak-heading" className={styles.heading}>
        Day Streak
      </h2>
      <p className={styles.note}>{encouragement(streak)}</p>

      {/* The week, spread across the card. It still sits in the scroller, so
          it slides rather than squeezes on a narrow one - but seven days is
          what this card shows, because seven is what reads at a glance. */}
      <DayStrip label="This week">
        <ol className={styles.week}>
          {week.map((day) => {
          const done = written.has(day.date);
          return (
            <li key={day.date} className={styles.day}>
              <span className={`caption ${styles.letter} ${day.isToday ? styles.todayLetter : ''}`}>
                {day.letter}
              </span>

              {done ? (
                <span className={styles.done} title={`${day.date} — written`}>
                  {/* The tick is the mark; the title and the label below carry
                      it in words, so the colour is never the only signal. */}
                  <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                    <path
                      d="M5 13l4 4L19 7"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span className={styles.srOnly}>written</span>
                </span>
              ) : (
                <span
                  className={`${styles.number} ${day.isToday ? styles.today : ''} ${
                    day.isFuture ? styles.future : ''
                  }`}
                  title={`${day.date} — ${day.isFuture ? 'not yet' : 'nothing written'}`}>
                  {day.dayOfMonth}
                </span>
              )}
            </li>
          );
          })}
        </ol>
      </DayStrip>
      <p className={`caption muted ${styles.total}`}>
        {streak} {streak === 1 ? 'day' : 'days'} in a row · {days}{' '}
        {days === 1 ? 'day' : 'days'} written altogether
      </p>
    </section>
  );
}

/**
 * Warm, but never false. A diary that congratulates you on a streak of zero is
 * a diary you stop believing, so the empty case says something true instead.
 */
function encouragement(streak: number): string {
  const name = OWNER_FIRST_NAME;
  if (streak === 0) return `Nothing yet today, ${name}. One paragraph is enough.`;
  if (streak === 1) return `That is a start, ${name}. Come back tomorrow.`;
  if (streak < 5) return `${streak} days running, ${name}. It is becoming a habit.`;
  return `You are doing really great, ${name}!`;
}
