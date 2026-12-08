import { toLocalDate, type LocalDate } from '@/lib/date';
import { streakDates } from '@/lib/streak';

/**
 * Reading a wake-up log.
 *
 * Pure functions over plain values, away from the file they came from, so the
 * rules about what counts as "on time" can be tested without a disk.
 */

export type WakeupDay = { date: LocalDate; time: string };

/** `HH:MM` compares correctly as a string, which is the whole reason for the format. */
export function isOnTime(time: string, target: string): boolean {
  return time <= target;
}

/**
 * The run of days you got up on time, ending today or yesterday.
 *
 * Yesterday still counts, for the same reason the writing streak allows it: at
 * seven in the morning you have not failed today, you have not lived it yet.
 * Only days that were logged AND on time are in the run - a day you got up
 * late is a break, and so is a day you did not log, because a tracker that
 * treats silence as success is measuring nothing.
 */
export function wakeupStreak(
  days: WakeupDay[],
  target: string,
  today: LocalDate = toLocalDate(),
): LocalDate[] {
  const onTime = days
    .filter((day) => isOnTime(day.time, target))
    .map((day) => day.date)
    .sort((a, b) => b.localeCompare(a));

  return streakDates(onTime, today);
}

/** The time logged for a day, or null. */
export function wakeupOn(days: WakeupDay[], date: LocalDate): string | null {
  return days.find((day) => day.date === date)?.time ?? null;
}

/**
 * The average of the times logged in a set of days, as `HH:MM`.
 *
 * Minutes since midnight, averaged, then back to a clock. Averaging the
 * strings themselves would be meaningless, and averaging hours and minutes
 * separately gives 06:30 and 07:45 an average of 06:87.
 */
export function averageWakeup(days: WakeupDay[]): string | null {
  if (days.length === 0) return null;

  const total = days.reduce((sum, day) => sum + minutesOf(day.time), 0);
  const average = Math.round(total / days.length);
  return `${String(Math.floor(average / 60)).padStart(2, '0')}:${String(average % 60).padStart(2, '0')}`;
}

export function minutesOf(time: string): number {
  const [hours, minutes] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

/** `06:05` as `6:05 am`. The log stores 24-hour; a person reads 12. */
export function formatClock(time: string): string {
  const [hoursText, minutes] = time.split(':');
  const hours = Number(hoursText);
  const suffix = hours < 12 ? 'am' : 'pm';
  // 0 is 12 am and 12 is 12 pm; the modulo alone gives both of them 0.
  const shown = hours % 12 === 0 ? 12 : hours % 12;
  return `${shown}:${minutes} ${suffix}`;
}

/**
 * The longest run of on-time mornings there has ever been.
 *
 * Unlike the current streak this ignores today entirely - it is a record, not
 * a state, and a record does not end because the morning has not happened
 * yet. Gaps break it the same way: a day that was not logged is not a day you
 * were up on time.
 */
export function longestWakeupStreak(days: WakeupDay[], target: string): number {
  const onTime = days
    .filter((day) => isOnTime(day.time, target))
    .map((day) => day.date)
    .sort();

  let longest = 0;
  let run = 0;
  let previous: LocalDate | null = null;

  for (const date of onTime) {
    run = previous !== null && isNextDay(previous, date) ? run + 1 : 1;
    if (run > longest) longest = run;
    previous = date;
  }
  return longest;
}

/** Whether `later` is the calendar day right after `earlier`. */
function isNextDay(earlier: LocalDate, later: LocalDate): boolean {
  const next = new Date(`${earlier}T00:00:00`);
  next.setDate(next.getDate() + 1);
  return toLocalDate(next) === later;
}

/** How many of the logged mornings beat the target, as a whole percentage. */
export function onTimeRate(days: WakeupDay[], target: string): number | null {
  if (days.length === 0) return null;
  const onTime = days.filter((day) => isOnTime(day.time, target)).length;
  return Math.round((onTime / days.length) * 100);
}

/** The earliest and latest times in the log, for the range under the average. */
export function wakeupRange(days: WakeupDay[]): { earliest: string; latest: string } | null {
  if (days.length === 0) return null;
  const times = days.map((day) => day.time).sort();
  return { earliest: times[0], latest: times[times.length - 1] };
}
