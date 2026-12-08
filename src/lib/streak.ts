import { differenceInCalendarDays } from 'date-fns';

import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * Consecutive days ending today or yesterday. Yesterday still counts so the
 * streak does not appear to break before the user has written today.
 */
export function currentStreak(datesDescending: LocalDate[], today = toLocalDate()): number {
  return streakDates(datesDescending, today).length;
}

/**
 * The days in the current streak, oldest first.
 *
 * The same run of days the count is taken from, returned rather than counted,
 * so a screen can show which days they were. A number says "7"; the dates say
 * which seven, and that is the thing worth looking at.
 */
export function streakDates(
  datesDescending: LocalDate[],
  today: LocalDate = toLocalDate(),
): LocalDate[] {
  // A day that has not happened is not part of a run of days that have. The
  // gap check below only looks for dates too far in the PAST, so a future one
  // sailed through as the newest date and then broke the chain behind it -
  // reporting a streak of 1 for a day nobody has lived, and hiding the real
  // streak ending today. New entries cannot be dated forward any more, but
  // older ones and imported ones can already be.
  const dates = datesDescending.filter((date) => date <= today);
  if (dates.length === 0) return [];

  const todayDate = fromLocalDate(today);
  const gapToNewest = differenceInCalendarDays(todayDate, fromLocalDate(dates[0]));
  if (gapToNewest > 1) return [];

  const run: LocalDate[] = [dates[0]];
  for (let index = 1; index < dates.length; index += 1) {
    const gap = differenceInCalendarDays(
      fromLocalDate(dates[index - 1]),
      fromLocalDate(dates[index]),
    );
    if (gap !== 1) break;
    run.push(dates[index]);
  }

  // Oldest first: a streak reads left to right, the way the days happened.
  return run.reverse();
}
