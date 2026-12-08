import { describe, expect, it } from 'vitest';

import {
  DIARY_START,
  clampMonth,
  currentMonth,
  earliestMonth,
  isAtEarliest,
  isAtLatest,
  isMonth,
  rangeFor,
  shiftMonth,
  toMonth,
} from '@/lib/period';

const SEPTEMBER = new Date('2026-09-17T12:00:00');

describe('months', () => {
  it('knows a month when it sees one', () => {
    expect(isMonth('2026-09')).toBe(true);
    expect(isMonth('2026-13')).toBe(false);
    expect(isMonth('2026-00')).toBe(false);
    expect(isMonth('2026-9')).toBe(false);
    expect(isMonth('september')).toBe(false);
    expect(isMonth(undefined)).toBe(false);
  });

  it('falls back to this month rather than failing on a hand-edited URL', () => {
    expect(toMonth('nonsense')).toBe(currentMonth());
    expect(toMonth(undefined)).toBe(currentMonth());
    expect(toMonth('2026-09')).toBe('2026-09');
  });

  it('steps across a year boundary', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
  });

  it('gives the first and last day, including February', () => {
    expect(rangeFor('2026-09')).toEqual({ start: '2026-09-01', end: '2026-09-30' });
    expect(rangeFor('2026-02')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
    // A leap year, which a fixed 28 would get wrong.
    expect(rangeFor('2028-02')).toEqual({ start: '2028-02-01', end: '2028-02-29' });
  });
});

describe('where the diary begins', () => {
  it('starts at September 2026 when there is nothing earlier', () => {
    expect(DIARY_START).toBe('2026-09');
    expect(earliestMonth(null)).toBe('2026-09');
    expect(earliestMonth('2026-09-17')).toBe('2026-09');
    expect(earliestMonth('2026-11-02')).toBe('2026-09');
  });

  it('moves back when an entry is older than the constant', () => {
    // The whole point. Its predecessor hardcoded the start and nothing else,
    // so a backdated entry landed in a month the screens clamped away and
    // showed nothing for (docs/lessons.md, 11). A floor that can hide real
    // writing is not a floor.
    expect(earliestMonth('2026-08-05')).toBe('2026-08');
    expect(earliestMonth('2019-01-31')).toBe('2019-01');
  });

  it('stops paging at both ends', () => {
    expect(isAtEarliest('2026-09', '2026-09')).toBe(true);
    expect(isAtEarliest('2026-08', '2026-09')).toBe(true);
    expect(isAtEarliest('2026-10', '2026-09')).toBe(false);

    // A diary cannot have a future.
    expect(isAtLatest('2026-09', SEPTEMBER)).toBe(true);
    expect(isAtLatest('2026-10', SEPTEMBER)).toBe(true);
    expect(isAtLatest('2026-08', SEPTEMBER)).toBe(false);
  });

  it('pulls a hand-edited URL back inside the range', () => {
    expect(clampMonth('2020-01', '2026-09', SEPTEMBER)).toBe('2026-09');
    expect(clampMonth('2030-01', '2026-09', SEPTEMBER)).toBe('2026-09');
    expect(clampMonth('2026-09', '2026-09', SEPTEMBER)).toBe('2026-09');
  });

  it('does not clamp away a month that holds real entries', () => {
    // August is before the constant, but an entry is there, so it is reachable.
    const earliest = earliestMonth('2026-08-05');
    expect(clampMonth('2026-08', earliest, SEPTEMBER)).toBe('2026-08');
    expect(isAtEarliest('2026-08', earliest)).toBe(true);
  });
});
