import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ExtractedEvent } from '@/db/repositories/events';

/**
 * The counting, against a real SQLite file.
 *
 * No model and no network - every figure here is SQL over rows, which is the
 * whole point of these screens. Run against the real driver rather than a
 * mock, because a mock of a driver proves nothing about the driver
 * (docs/lessons.md, 10).
 */

const project = process.cwd();
const scratch = mkdtempSync(path.join(tmpdir(), 'nyabagam-insights-'));

const source = path.join(project, 'src', 'db', 'migrations');
const target = path.join(scratch, 'src', 'db', 'migrations');
mkdirSync(target, { recursive: true });
for (const file of readdirSync(source)) {
  copyFileSync(path.join(source, file), path.join(target, file));
}
process.chdir(scratch);

const { createEntry } = await import('@/db/repositories/entries');
const { replaceEventsForEntry } = await import('@/db/repositories/events');
const { resolveEntity } = await import('@/db/repositories/entities');
const { setEntryTags } = await import('@/db/repositories/tags');
const insights = await import('@/db/repositories/insights');

afterAll(() => {
  process.chdir(project);
  try {
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    // Windows keeps the SQLite file open past the run. Temp collects it.
  }
});

const SEPTEMBER = { start: '2026-09-01', end: '2026-09-30' };

function event(over: Partial<ExtractedEvent>): ExtractedEvent {
  return {
    action: 'did a thing',
    category: 'other',
    amount: null,
    amountDirection: null,
    expenseCategory: null,
    currency: null,
    eventDate: '2026-09-10',
    eventDateStated: false,
    timeValue: null,
    timeGranularity: 'none',
    period: null,
    sourceText: 'did a thing',
    confidence: 0.9,
    entityName: null,
    entityType: null,
    ...over,
  };
}

beforeAll(async () => {
  const a = await createEntry({
    uid: '20260910-0900',
    entryDate: '2026-09-10',
    rawText: 'Filled petrol for 760. Salary 30000 credited. Gave 500 to Amma.',
  });
  await replaceEventsForEntry(
    a.id,
    [
      event({ action: 'filled petrol', category: 'maintenance', amount: 760, amountDirection: 'spent', expenseCategory: 'fuel', entityName: 'the bunk', entityType: 'place' }),
      event({ action: 'salary credited', category: 'finance', amount: 30000, amountDirection: 'received', expenseCategory: 'income' }),
      event({ action: 'gave to Amma', category: 'family', amount: 500, amountDirection: 'spent', expenseCategory: 'transfers', entityName: 'Amma', entityType: 'person' }),
    ],
    resolveEntity,
  );
  await setEntryTags(a.id, ['money', 'family']);

  const b = await createEntry({
    uid: '20260912-1000',
    entryDate: '2026-09-12',
    rawText: 'Petrol again, 400. Someone owed me 200 but it is not clear if it came.',
  });
  await replaceEventsForEntry(
    b.id,
    [
      event({ action: 'petrol again', category: 'maintenance', amount: 400, amountDirection: 'spent', expenseCategory: 'fuel', eventDate: '2026-09-12' }),
      // Direction the entry never established. Counted in neither total.
      event({ action: 'unclear 200', category: 'finance', amount: 200, amountDirection: null, eventDate: '2026-09-12' }),
    ],
    resolveEntity,
  );
  await setEntryTags(b.id, ['money']);

  // A month away, so the range filters have something to exclude.
  const c = await createEntry({
    uid: '20260805-0800',
    entryDate: '2026-08-05',
    rawText: 'August petrol, 999.',
  });
  await replaceEventsForEntry(
    c.id,
    [event({ action: 'august petrol', category: 'maintenance', amount: 999, amountDirection: 'spent', expenseCategory: 'fuel', eventDate: '2026-08-05' })],
    resolveEntity,
  );
});

describe('money', () => {
  it('never adds the two directions together', async () => {
    const flow = await insights.moneyFlow(SEPTEMBER);
    expect(flow.spent).toBe(1660); // 760 + 500 + 400
    expect(flow.received).toBe(30000);
    // Reported on its own, in neither total. Guessing is the bug this avoids.
    expect(flow.unclear).toBe(200);
  });

  it('keeps another month out', async () => {
    const august = await insights.moneyFlow({ start: '2026-08-01', end: '2026-08-31' });
    expect(august.spent).toBe(999);
    expect(august.received).toBe(0);
  });

  it('breaks spending down by what it was for', async () => {
    const slices = await insights.spendByExpense(SEPTEMBER, 'spent');
    const byName = Object.fromEntries(slices.map((s) => [s.expenseCategory, s.total]));
    expect(byName.fuel).toBe(1160); // 760 + 400
    expect(byName.transfers).toBe(500);
    // Income is the other direction and must not appear under spending.
    expect(byName.income).toBeUndefined();
    // Biggest first, so the shape reads at a glance.
    expect(slices[0].expenseCategory).toBe('fuel');
  });

  it('breaks incoming money down separately', async () => {
    const slices = await insights.spendByExpense(SEPTEMBER, 'received');
    expect(slices).toHaveLength(1);
    expect(slices[0].expenseCategory).toBe('income');
    expect(slices[0].total).toBe(30000);
  });

  it('lists every amount behind one slice, each traceable to its entry', async () => {
    const lines = await insights.listExpenses(SEPTEMBER, 'spent', 'fuel');
    expect(lines.map((line) => line.amount).sort((x, y) => x - y)).toEqual([400, 760]);
    // The uid, not the rowid: a chip has to open the entry on any machine.
    expect(lines.every((line) => /^\d{8}-\d{4}/.test(line.entryUid))).toBe(true);
    expect(lines.every((line) => line.sourceText.length > 0)).toBe(true);
  });

  it('shows the month as a ledger, quiet days omitted', async () => {
    const days = await insights.moneyByDay(SEPTEMBER);
    expect(days.map((day) => day.date)).toEqual(['2026-09-12', '2026-09-10']);
    expect(days.find((day) => day.date === '2026-09-10')?.received).toBe(30000);
    // The 200 of unknown direction lands in neither column.
    expect(days.find((day) => day.date === '2026-09-12')?.spent).toBe(400);
    expect(days.find((day) => day.date === '2026-09-12')?.received).toBe(0);
  });
});

describe('the shape of a month', () => {
  it('counts entries, days and events in range', async () => {
    const totals = await insights.countTotals(SEPTEMBER);
    expect(totals.entries).toBe(2);
    expect(totals.days).toBe(2);
    expect(totals.events).toBe(5);
  });

  it('ranks categories, most frequent first, ties broken alphabetically', async () => {
    const categories = await insights.countByCategory(SEPTEMBER);

    // maintenance (two petrol) and finance (salary, and the unclear 200) both
    // have two. A tie has to resolve the same way on every read or the bars
    // reorder themselves between visits for no reason the reader can see.
    expect(categories.slice(0, 2)).toEqual([
      { category: 'finance', count: 2 },
      { category: 'maintenance', count: 2 },
    ]);
    expect(categories.find((row) => row.category === 'family')?.count).toBe(1);
  });

  it('gives each day one category for its dot, and only summarized days', async () => {
    const days = await insights.listDayCategories(SEPTEMBER);
    expect(days).toHaveLength(2);
    // A tie breaks alphabetically so the colour never flickers between reads.
    expect(days.find((day) => day.date === '2026-09-10')?.category).toBe('family');
    expect(days.find((day) => day.date === '2026-09-12')?.category).toBe('finance');
  });

  it('finds the people and things that came up', async () => {
    const entities = await insights.topEntities(SEPTEMBER);
    expect(entities.map((entity) => entity.name).sort()).toEqual(['Amma', 'the bunk']);
  });

  it('counts tags', async () => {
    const tags = await insights.topTags(SEPTEMBER);
    expect(tags.find((tag) => tag.name === 'money')?.count).toBe(2);
    expect(tags.find((tag) => tag.name === 'family')?.count).toBe(1);
  });

  it('reads the diary start from the entries rather than a constant', async () => {
    // The predecessor hardcoded this, and a backdated entry made it wrong -
    // the drill-down then showed nothing for a month that plainly had
    // spending in it (docs/lessons.md, 11).
    expect(await insights.firstEntryDate()).toBe('2026-08-05');
  });
});
