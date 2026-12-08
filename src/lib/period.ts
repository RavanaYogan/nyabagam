import { addMonths, endOfMonth, format, startOfMonth } from 'date-fns';

import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * The window the insight screens count over.
 *
 * A month, named explicitly as `YYYY-MM`, rather than "this month" and "last
 * month". The predecessor had only those two, which meant anything older than
 * five weeks was unreachable and a backdated entry could land somewhere no
 * screen could show. A month you can name is a month you can navigate to.
 */

/** `2026-09`. Sorts chronologically, same as LocalDate and for the same reason. */
export type Month = string;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export function isMonth(value: string | undefined): value is Month {
  return typeof value === 'string' && MONTH.test(value);
}

export function currentMonth(today: Date = new Date()): Month {
  return format(today, 'yyyy-MM');
}

/** Falls back to this month rather than failing on a hand-edited URL. */
export function toMonth(value: string | undefined): Month {
  return isMonth(value) ? value : currentMonth();
}

function anchorOf(month: Month): Date {
  // The first of the month at local midnight. `-01` because a bare `YYYY-MM`
  // is parsed inconsistently, and this is the one date the string definitely
  // contains.
  return fromLocalDate(`${month}-01`);
}

export function rangeFor(month: Month): { start: LocalDate; end: LocalDate } {
  const anchor = anchorOf(month);
  return { start: toLocalDate(startOfMonth(anchor)), end: toLocalDate(endOfMonth(anchor)) };
}

export function shiftMonth(month: Month, direction: 1 | -1): Month {
  return format(addMonths(anchorOf(month), direction), 'yyyy-MM');
}

/** "September 2026" */
export function monthTitle(month: Month): string {
  return format(anchorOf(month), 'MMMM yyyy');
}

export function monthAnchor(month: Month): Date {
  return anchorOf(month);
}

/**
 * Whether there is any point offering the next month.
 *
 * A diary cannot have a future, so paging past the current month would show an
 * empty screen that looks like a bug.
 */
export function isAtLatest(month: Month, today: Date = new Date()): boolean {
  return month >= currentMonth(today);
}

/** The month the diary began. Nothing before this was ever written. */
export const DIARY_START: Month = '2026-09';

/**
 * The earliest month worth offering.
 *
 * `DIARY_START` normally, but never later than an entry that actually exists.
 * Its predecessor hardcoded this and nothing else, and the moment an entry was
 * given an earlier date by hand the constant was wrong: the screen clamped to
 * it and showed nothing for a month that plainly had writing in it
 * (docs/lessons.md, 11).
 *
 * So the constant sets where paging stops, and the data can always overrule
 * it. A fixed floor that can hide real entries is not a floor, it is a bug.
 */
export function earliestMonth(firstEntry: LocalDate | null): Month {
  if (!firstEntry) return DIARY_START;
  const entryMonth = firstEntry.slice(0, 7);
  return entryMonth < DIARY_START ? entryMonth : DIARY_START;
}

export function isAtEarliest(month: Month, earliest: Month): boolean {
  return month <= earliest;
}

/** Keeps a hand-edited URL inside the range the arrows offer. */
export function clampMonth(month: Month, earliest: Month, today: Date = new Date()): Month {
  if (month < earliest) return earliest;
  const latest = currentMonth(today);
  return month > latest ? latest : month;
}
