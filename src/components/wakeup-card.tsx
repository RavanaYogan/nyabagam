'use client';

import { mdiBedOutline, mdiWeatherSunny, mdiWeatherSunsetUp } from '@mdi/js';
import Link from 'next/link';
import { useState, useTransition } from 'react';

import { logWakeup, setWakeupTarget, unlogWakeup } from '@/app/actions';
import { Icon } from '@/components/icon';
import { OWNER_FIRST_NAME } from '@/constants/owner';
import type { LocalDate } from '@/lib/date';
import type { WeekDay } from '@/lib/week';
import { averageWakeup, formatClock, isOnTime, wakeupOn, wakeupStreak } from '@/lib/wakeup';
import type { WakeupLog } from '@/server/wakeups';

import styles from './wakeup-card.module.css';

/**
 * Getting up, as a run of days.
 *
 * Shaped like the writing streak on purpose - the same ring, the same strip -
 * because they are the same kind of fact and looking at them should cost the
 * same.
 *
 * A time gets here one of two ways: you type it, or a sync reads one your own
 * entry named ("woke up at 5.40"). Only an hour actually written down is ever
 * taken - "woke up late" stays unlogged rather than becoming an invented
 * 08:00, because the whole point of a streak is that its numbers are real.
 * A time you typed is never overwritten by a sync.
 */
export function WakeupCard({
  log,
  today,
  week,
}: {
  log: WakeupLog;
  today: LocalDate;
  /** This week, Monday to Sunday. Seven days, which is what fits and reads. */
  week: WeekDay[];
}) {
  const [saved, setSaved] = useState(log);
  const [pending, startTransition] = useTransition();
  const [editingTarget, setEditingTarget] = useState(false);

  const loggedToday = wakeupOn(saved.days, today);
  const streak = wakeupStreak(saved.days, saved.target, today);
  const average = averageWakeup(saved.days.slice(0, 7));

  const save = (work: () => Promise<WakeupLog>) => {
    startTransition(async () => {
      setSaved(await work());
    });
  };

  return (
    <section className={`card ${styles.card}`} aria-labelledby="wakeup-heading">
      {/* The card is the link, the way the other cards are. The time field
          and the target sit above it, so setting either one does not open the
          page instead. */}
      <Link href="/wakeup" className={styles.cardLink} aria-label="Every morning you have logged" />

      <div className={styles.ring}>
        <Icon path={mdiWeatherSunsetUp} size={44} />
      </div>

      <p className={styles.count}>{streak.length}</p>
      <h2 id="wakeup-heading" className={styles.heading}>
        Up on time
      </h2>
      <p className={styles.note}>{encouragement(streak.length, loggedToday, saved.target)}</p>

      {/* Today's time, and the way to set it. A time input rather than a
          button: "I was up" is not the fact being kept, the hour is. */}
      <div className={`box ${styles.today}`}>
        {/* Sun for the hour you got up, bed for the hour you are aiming at.
            Two icons for two different times, so the row you are reading is
            obvious before the words are. */}
        <span className={styles.sun} aria-hidden="true">
          <Icon path={mdiWeatherSunny} size={18} />
        </span>

        <label className={styles.field}>
          <span className="caption muted">Up today at</span>
          <input
            type="time"
            value={loggedToday ?? ''}
            disabled={pending}
            onChange={(event) => {
              const time = event.target.value;
              // An emptied field means "I did not mean to log this", which is
              // a removal, not a wake-up at midnight.
              save(() => (time ? logWakeup(today, time) : unlogWakeup(today)));
            }}
            className={styles.time}
          />
        </label>

        {loggedToday ? (
          <span
            className={`caption ${isOnTime(loggedToday, saved.target) ? styles.good : styles.late}`}>
            {isOnTime(loggedToday, saved.target)
              ? 'on time'
              : `${formatClock(loggedToday)} · late`}
          </span>
        ) : (
          <span className="caption muted">not logged</span>
        )}
      </div>

      {/*
        The week, Monday to Sunday. Filled when you were up in time, ringed in
        the warning colour when you were late, plain when nothing was logged.
        Late and unlogged are different facts and are never drawn the same.
        The whole log, with every date, is a click away on the card.
      */}
      <ol className={styles.week} aria-label="This week">
          {week.map((day) => {
            const logged = saved.days.find((entry) => entry.date === day.date) ?? null;
            const time = wakeupOn(saved.days, day.date);
            const onTime = time !== null && isOnTime(time, saved.target);
            const title = time
              ? `${day.date} — up at ${formatClock(time)}${onTime ? '' : ', late'}${
                  logged?.source === 'diary' ? ', from your entry' : ''
                }`
              : day.isFuture
                ? `${day.date} — not yet`
                : `${day.date} — nothing logged`;

            return (
              <li key={day.date} className={styles.day} title={title}>
                <span
                  className={`caption ${styles.letter} ${day.isToday ? styles.todayLetter : ''}`}>
                  {day.letter}
                </span>

                {/* The time reads as a time, in the open. It was in the circle
                    before, which made five characters fight a shape meant for
                    two - and left nowhere to say which day it was. */}
                <span
                  className={`${styles.clock} ${onTime ? styles.onTimeText : ''} ${
                    time && !onTime ? styles.lateText : ''
                  } ${logged?.source === 'diary' ? styles.fromDiary : ''}`}>
                  {/* 24-hour in the strip: seven columns leave no room for
                      an am that every morning has anyway. The title on the
                      cell says it the long way. */}
                  {time ?? '—'}
                </span>

                {/* The verdict, and nothing written in it. The weekday above
                    already says which day this is, and a date repeated under
                    every column was a second calendar on a card that is not
                    one. */}
                <span
                  className={`${styles.mark} ${onTime ? styles.onTime : ''} ${
                    time && !onTime ? styles.wasLate : ''
                  } ${day.isFuture ? styles.future : ''}`}
                  aria-hidden="true"
                />
              </li>
            );
          })}
      </ol>

      <div className={styles.footer}>
        {editingTarget ? (
          <label className={`${styles.field} ${styles.targetField}`}>
            <span className="caption muted">
              <Icon path={mdiBedOutline} size={14} /> Be up by
            </span>
            <input
              type="time"
              value={saved.target}
              autoFocus
              onChange={(event) => save(() => setWakeupTarget(event.target.value))}
              onBlur={() => setEditingTarget(false)}
              className={styles.time}
            />
          </label>
        ) : (
          <button
            type="button"
            className={`caption ${styles.target}`}
            onClick={() => setEditingTarget(true)}>
            <Icon path={mdiBedOutline} size={14} />
            Target {formatClock(saved.target)} · change
          </button>
        )}

        {average ? (
          <span className="caption muted">
            {formatClock(average)} average over your last {Math.min(saved.days.length, 7)}
          </span>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Warm, but never false. Congratulating a streak of zero is how a tracker
 * stops being believed, so the empty case says something true instead.
 */
function encouragement(streak: number, loggedToday: string | null, target: string): string {
  const name = OWNER_FIRST_NAME;
  if (streak === 0 && !loggedToday) return `What time were you up today, ${name}?`;
  if (streak === 0) return `Later than ${formatClock(target)} today. Tomorrow starts it again.`;
  if (streak === 1) return `One morning, ${name}. The second is the hard one.`;
  if (streak < 5) return `${streak} mornings running. It is becoming a habit.`;
  return `${streak} mornings, ${name}. That is who you are now.`;
}
