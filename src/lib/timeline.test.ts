import { describe, expect, it } from 'vitest';

import { collapseByDay, countByDay } from '@/lib/timeline';
import type { Entry, ProcessingStatus } from '@/types/entry';

function entry(uid: string, date: string, processing: ProcessingStatus, updated = uid): Entry {
  return {
    id: 0,
    uid,
    entryDate: date,
    rawText: uid,
    cleanedText: null,
    title: null,
    summary: null,
    status: 'saved',
    processingStatus: processing,
    processingAttempts: 0,
    processingError: null,
    suggestedTitles: [],
    promptVersion: null,
    extractionModel: null,
    processedAt: null,
    createdAt: uid,
    updatedAt: updated,
  };
}

describe('one day, one row', () => {
  it('keeps every sitting while the day is unread', () => {
    // Nothing has claimed to be the account of this day yet, so hiding one of
    // these would be hiding writing.
    const entries = [
      entry('c', '2026-09-19', 'idle'),
      entry('b', '2026-09-19', 'idle'),
      entry('a', '2026-09-19', 'failed'),
    ];
    expect(collapseByDay(entries).map((row) => row.uid)).toEqual(['c', 'b', 'a']);
  });

  it('drops the rest of the date once one is summarized', () => {
    const entries = [
      entry('c', '2026-09-19', 'idle'),
      entry('b', '2026-09-19', 'ready'),
      entry('a', '2026-09-19', 'idle'),
    ];
    expect(collapseByDay(entries).map((row) => row.uid)).toEqual(['b']);
  });

  it('takes the newest summary when a day has more than one', () => {
    const entries = [
      entry('b', '2026-09-19', 'ready', '2026-09-19T20:00:00Z'),
      entry('a', '2026-09-19', 'ready', '2026-09-19T08:00:00Z'),
    ];
    expect(collapseByDay(entries).map((row) => row.uid)).toEqual(['b']);
  });

  it('decides each day separately', () => {
    const entries = [
      entry('d', '2026-09-19', 'idle'),
      entry('c', '2026-09-19', 'idle'),
      entry('b', '2026-09-18', 'ready'),
      entry('a', '2026-09-18', 'idle'),
    ];
    expect(collapseByDay(entries).map((row) => row.uid)).toEqual(['d', 'c', 'b']);
  });

  it('keeps the order it was given', () => {
    const entries = [
      entry('c', '2026-09-19', 'ready'),
      entry('b', '2026-09-18', 'ready'),
      entry('a', '2026-09-17', 'ready'),
    ];
    expect(collapseByDay(entries).map((row) => row.uid)).toEqual(['c', 'b', 'a']);
  });

  it('has nothing to do with an empty diary', () => {
    expect(collapseByDay([])).toEqual([]);
  });
});

describe('how many sittings a day had', () => {
  it('counts every entry on each date', () => {
    const counts = countByDay([
      entry('c', '2026-09-19', 'ready'),
      entry('b', '2026-09-19', 'idle'),
      entry('a', '2026-09-18', 'idle'),
    ]);
    expect(counts.get('2026-09-19')).toBe(2);
    expect(counts.get('2026-09-18')).toBe(1);
  });
});
