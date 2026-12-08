import { addDays, eachDayOfInterval, endOfWeek, format, startOfWeek, subWeeks } from 'date-fns';

import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * Weeks, for the cards that compare one against the last.
 *
 * Monday first. The rest of the app already starts its weeks on Monday - the
 * calendar grid does - and two different ideas of where a week begins is the
 * kind of thing nobody notices until two screens disagree about the same seven
 * days.
 */

const WEEK_OPTIONS = { weekStartsOn: 1 as const };

export type Week = { start: LocalDate; end: LocalDate };

export function thisWeek(today: LocalDate = toLocalDate()): Week {
  const now = fromLocalDate(today);
  return {
    start: toLocalDate(startOfWeek(now, WEEK_OPTIONS)),
    end: toLocalDate(endOfWeek(now, WEEK_OPTIONS)),
  };
}

export function lastWeek(today: LocalDate = toLocalDate()): Week {
  const previous = subWeeks(fromLocalDate(today), 1);
  return {
    start: toLocalDate(startOfWeek(previous, WEEK_OPTIONS)),
    end: toLocalDate(endOfWeek(previous, WEEK_OPTIONS)),
  };
}

export type WeekDay = {
  date: LocalDate;
  /** M, T, W... Duplicated letters are fine; the column position disambiguates. */
  letter: string;
  dayOfMonth: number;
  isToday: boolean;
  /** A day that has not happened. Shown, but never as a day you failed to write. */
  isFuture: boolean;
};

/** The seven days of a week, Monday first, each labelled. */
export function daysOfWeek(week: Week, today: LocalDate = toLocalDate()): WeekDay[] {
  return eachDayOfInterval({
    start: fromLocalDate(week.start),
    end: fromLocalDate(week.end),
  }).map((day) => {
    const date = toLocalDate(day);
    return {
      date,
      letter: format(day, 'EEEEE'),
      dayOfMonth: day.getDate(),
      isToday: date === today,
      isFuture: date > today,
    };
  });
}

/** "Dec 25 - Today" for the current week, "Dec 18 - 24" for one that has ended. */
export function weekLabel(week: Week, today: LocalDate = toLocalDate()): string {
  const start = fromLocalDate(week.start);
  const end = fromLocalDate(week.end);

  if (week.end >= today) return `${format(start, 'd MMM')} – Today`;

  // The month is only worth repeating when the week crosses one.
  const sameMonth = format(start, 'MMM') === format(end, 'MMM');
  return sameMonth
    ? `${format(start, 'd MMM')} – ${format(end, 'd')}`
    : `${format(start, 'd MMM')} – ${format(end, 'd MMM')}`;
}

/**
 * How much this week is up or down on last, as a percentage.
 *
 * Null when last week was empty. A rise from nothing is not a percentage, and
 * "+∞%" or "+100%" both claim a comparison that cannot be made - the honest
 * answer is to show the two counts and skip the arrow.
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

/** Every date in a week, for lining a chart up against seven fixed columns. */
export function weekDates(week: Week): LocalDate[] {
  const dates: LocalDate[] = [];
  let cursor = fromLocalDate(week.start);
  for (let index = 0; index < 7; index += 1) {
    dates.push(toLocalDate(cursor));
    cursor = addDays(cursor, 1);
  }
  return dates;
}

