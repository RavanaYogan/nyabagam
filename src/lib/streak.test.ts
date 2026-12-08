import { describe, expect, it } from 'vitest';

import { currentStreak, streakDates } from '@/lib/streak';

const TODAY = '2026-09-17';

describe('the current streak', () => {
  it('counts consecutive days ending today', () => {
    const dates = ['2026-09-17', '2026-09-16', '2026-09-15'];
    expect(streakDates(dates, TODAY)).toEqual(['2026-09-15', '2026-09-16', '2026-09-17']);
    expect(currentStreak(dates, TODAY)).toBe(3);
  });

  it('comes back oldest first, because a streak reads left to right', () => {
    const run = streakDates(['2026-09-17', '2026-09-16'], TODAY);
    expect(run[0] < run[1]).toBe(true);
  });

  it('still counts when today has not been written yet', () => {
    // Yesterday keeps the streak alive, or it would appear broken every
    // morning before the day has been written up.
    expect(currentStreak(['2026-09-16', '2026-09-15'], TODAY)).toBe(2);
  });

  it('is broken by a missing day', () => {
    expect(streakDates(['2026-09-17', '2026-09-15'], TODAY)).toEqual(['2026-09-17']);
  });

  it('is zero when the newest entry is older than yesterday', () => {
    expect(streakDates(['2026-09-14', '2026-09-13'], TODAY)).toEqual([]);
    expect(currentStreak(['2026-09-14'], TODAY)).toBe(0);
  });

  it('is zero for an empty diary', () => {
    expect(streakDates([], TODAY)).toEqual([]);
  });

  it('ignores a day that has not happened', () => {
    // New entries cannot be dated forward, but an imported or older one can
    // already be. A future date sailed through as the newest and then broke
    // the chain behind it - reporting a streak of 1 for a day nobody lived,
    // and hiding the real one ending today.
    const dates = ['2026-12-25', '2026-09-17', '2026-09-16'];
    expect(streakDates(dates, TODAY)).toEqual(['2026-09-16', '2026-09-17']);
    expect(currentStreak(dates, TODAY)).toBe(2);
  });

  it('crosses a month boundary', () => {
    const dates = ['2026-09-01', '2026-08-31', '2026-08-30'];
    expect(currentStreak(dates, '2026-09-01')).toBe(3);
  });

  it('counts a single day', () => {
    expect(streakDates([TODAY], TODAY)).toEqual([TODAY]);
  });
});
