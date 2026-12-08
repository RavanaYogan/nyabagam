import { describe, expect, it } from 'vitest';

import { daysOfWeek, lastWeek, percentChange, thisWeek, weekDates, weekLabel } from '@/lib/week';

// A Thursday, so the week has days on both sides of it.
const THURSDAY = '2026-09-17';

describe('weeks', () => {
  it('starts on Monday, like the calendar grid', () => {
    // Two different ideas of where a week begins is the kind of thing nobody
    // notices until two screens disagree about the same seven days.
    expect(thisWeek(THURSDAY)).toEqual({ start: '2026-09-14', end: '2026-09-20' });
    expect(lastWeek(THURSDAY)).toEqual({ start: '2026-09-07', end: '2026-09-13' });
  });

  it('gives seven dates in order', () => {
    const dates = weekDates(thisWeek(THURSDAY));
    expect(dates).toHaveLength(7);
    expect(dates[0]).toBe('2026-09-14');
    expect(dates[6]).toBe('2026-09-20');
  });

  it('labels each day and marks today', () => {
    const days = daysOfWeek(thisWeek(THURSDAY), THURSDAY);
    expect(days.map((day) => day.letter)).toEqual(['M', 'T', 'W', 'T', 'F', 'S', 'S']);
    expect(days.filter((day) => day.isToday).map((day) => day.date)).toEqual([THURSDAY]);
  });

  it('separates days still to come from days that were missed', () => {
    const days = daysOfWeek(thisWeek(THURSDAY), THURSDAY);
    // Friday onward has not happened. Drawing those as failures would be a
    // judgement about days nobody has lived yet.
    expect(days.filter((day) => day.isFuture).map((day) => day.date)).toEqual([
      '2026-09-18',
      '2026-09-19',
      '2026-09-20',
    ]);
    expect(days.find((day) => day.date === '2026-09-14')?.isFuture).toBe(false);
  });

  it('says "Today" for a week still running, and dates for one that ended', () => {
    expect(weekLabel(thisWeek(THURSDAY), THURSDAY)).toBe('14 Sep – Today');
    expect(weekLabel(lastWeek(THURSDAY), THURSDAY)).toBe('7 Sep – 13');
  });

  it('repeats the month only when the week crosses one', () => {
    // 31 Aug to 6 Sep.
    expect(weekLabel({ start: '2026-08-31', end: '2026-09-06' }, THURSDAY)).toBe('31 Aug – 6 Sep');
  });
});

describe('percentage change', () => {
  it('reports a rise and a fall to one decimal', () => {
    expect(percentChange(11, 7)).toBe(57.1);
    expect(percentChange(7, 11)).toBe(-36.4);
  });

  it('is zero when nothing moved', () => {
    expect(percentChange(5, 5)).toBe(0);
  });

  it('refuses to compare against nothing', () => {
    // A rise from zero is not a percentage. "+100%" and "+∞%" both claim a
    // comparison that cannot be made, so the card shows the two counts and
    // skips the arrow instead.
    expect(percentChange(4, 0)).toBeNull();
    expect(percentChange(0, 0)).toBeNull();
  });
});

