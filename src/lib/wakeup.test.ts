import { describe, expect, it } from 'vitest';

import {
  averageWakeup,
  formatClock,
  isOnTime,
  longestWakeupStreak,
  onTimeRate,
  wakeupOn,
  wakeupRange,
  wakeupStreak,
} from '@/lib/wakeup';

const TODAY = '2026-09-17';
const TARGET = '06:00';

describe('being up on time', () => {
  it('counts the target minute itself', () => {
    expect(isOnTime('06:00', TARGET)).toBe(true);
    expect(isOnTime('05:59', TARGET)).toBe(true);
    expect(isOnTime('06:01', TARGET)).toBe(false);
  });
});

describe('the wake-up streak', () => {
  it('counts consecutive days you were up on time', () => {
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-16', time: '05:55' },
      { date: '2026-09-15', time: '06:00' },
    ];
    expect(wakeupStreak(days, TARGET, TODAY)).toEqual([
      '2026-09-15',
      '2026-09-16',
      '2026-09-17',
    ]);
  });

  it('is broken by a day you got up late', () => {
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-16', time: '07:30' },
      { date: '2026-09-15', time: '05:30' },
    ];
    expect(wakeupStreak(days, TARGET, TODAY)).toEqual(['2026-09-17']);
  });

  it('is broken by a day you did not log', () => {
    // Silence is not success. A tracker that counted unlogged days would
    // report its longest streak on the days you stopped using it.
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-15', time: '05:30' },
    ];
    expect(wakeupStreak(days, TARGET, TODAY)).toEqual(['2026-09-17']);
  });

  it('survives a today that has not been logged yet', () => {
    const days = [
      { date: '2026-09-16', time: '05:40' },
      { date: '2026-09-15', time: '05:30' },
    ];
    expect(wakeupStreak(days, TARGET, TODAY)).toHaveLength(2);
  });

  it('is empty when the last on-time day is older than yesterday', () => {
    expect(wakeupStreak([{ date: '2026-09-14', time: '05:00' }], TARGET, TODAY)).toEqual([]);
  });

  it('moves with the target', () => {
    const days = [{ date: '2026-09-17', time: '07:15' }];
    expect(wakeupStreak(days, '06:00', TODAY)).toEqual([]);
    expect(wakeupStreak(days, '07:30', TODAY)).toEqual(['2026-09-17']);
  });
});

describe('reading the log', () => {
  it('finds the time logged for a day', () => {
    const days = [{ date: '2026-09-17', time: '05:40' }];
    expect(wakeupOn(days, '2026-09-17')).toBe('05:40');
    expect(wakeupOn(days, '2026-09-16')).toBeNull();
  });

  it('averages across the hour boundary', () => {
    // The point of minutes-since-midnight: averaging the two halves
    // separately gives 06:87.
    const average = averageWakeup([
      { date: '2026-09-17', time: '06:30' },
      { date: '2026-09-16', time: '07:45' },
    ]);
    expect(average).toBe('07:08');
  });

  it('has no average with nothing logged', () => {
    expect(averageWakeup([])).toBeNull();
  });

  it('reads a 24-hour time as a clock', () => {
    expect(formatClock('05:40')).toBe('5:40 am');
    expect(formatClock('00:15')).toBe('12:15 am');
    expect(formatClock('12:05')).toBe('12:05 pm');
    expect(formatClock('13:00')).toBe('1:00 pm');
  });
});

describe('the record', () => {
  const TARGET_SIX = '06:00';

  it('finds the longest run anywhere in the log', () => {
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-10', time: '05:30' },
      { date: '2026-09-09', time: '05:20' },
      { date: '2026-09-08', time: '05:10' },
      { date: '2026-09-07', time: '07:00' },
    ];
    expect(longestWakeupStreak(days, TARGET_SIX)).toBe(3);
  });

  it('does not end because today has not happened', () => {
    // A record is not a state. This one ran out a fortnight ago and is still
    // the record.
    const days = [
      { date: '2026-09-01', time: '05:00' },
      { date: '2026-09-02', time: '05:00' },
    ];
    expect(longestWakeupStreak(days, TARGET_SIX)).toBe(2);
  });

  it('is zero when nothing was ever on time', () => {
    expect(longestWakeupStreak([{ date: '2026-09-01', time: '09:00' }], TARGET_SIX)).toBe(0);
  });

  it('counts the share of mornings that beat the target', () => {
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-16', time: '07:30' },
      { date: '2026-09-15', time: '05:30' },
      { date: '2026-09-14', time: '05:30' },
    ];
    expect(onTimeRate(days, TARGET_SIX)).toBe(75);
    expect(onTimeRate([], TARGET_SIX)).toBeNull();
  });

  it('reports the earliest and latest times logged', () => {
    const days = [
      { date: '2026-09-17', time: '05:40' },
      { date: '2026-09-16', time: '09:05' },
      { date: '2026-09-15', time: '04:55' },
    ];
    expect(wakeupRange(days)).toEqual({ earliest: '04:55', latest: '09:05' });
    expect(wakeupRange([])).toBeNull();
  });
});
