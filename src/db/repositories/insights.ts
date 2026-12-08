import 'server-only';

import type { Category } from '@/constants/categories';
import { FALLBACK_EXPENSE, type ExpenseCategory } from '@/constants/expenses';
import { getDatabase } from '@/db/database';
import type { AmountDirection } from '@/db/repositories/events';
import type { LocalDate } from '@/lib/date';

/**
 * Everything the insight screens show is counted by SQL over a date range. No
 * model is involved and none is needed - these are facts about what was
 * written, not interpretations of it, and a format string over a counted row
 * cannot invent a number.
 *
 * One rule about what counts, in one place: an amount is included when it has
 * a value and a currency of INR. The schema already refuses an amount without
 * a currency, so the two halves cannot drift the way they did before
 * (docs/lessons.md, 7).
 */

export type DateRange = { start: LocalDate; end: LocalDate };

const COUNTABLE = `e.amount IS NOT NULL AND e.currency = 'INR'`;
const LIVE = `en.status != 'deleted'`;

export type Totals = { entries: number; days: number; words: number; events: number };

export async function countTotals(range: DateRange): Promise<Totals> {
  const db = await getDatabase();

  const row = await db.first<{ entries: number; days: number; words: number }>(
    `SELECT COUNT(*) AS entries,
            COUNT(DISTINCT entry_date) AS days,
            -- Spaces plus one. Approximate on purpose: SQLite has no
            -- tokenizer and a headline word count does not need one.
            COALESCE(SUM(LENGTH(TRIM(raw_text)) - LENGTH(REPLACE(TRIM(raw_text), ' ', '')) + 1), 0)
              AS words
       FROM entries
      WHERE status != 'deleted' AND entry_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );

  const events = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total FROM events e
       JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );

  return {
    entries: row?.entries ?? 0,
    days: row?.days ?? 0,
    words: row?.entries ? (row.words ?? 0) : 0,
    events: events?.total ?? 0,
  };
}

export type CategoryCount = { category: Category; count: number };

export async function countByCategory(range: DateRange): Promise<CategoryCount[]> {
  const db = await getDatabase();
  return db.all<CategoryCount>(
    `SELECT e.category, COUNT(*) AS count
       FROM events e JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ?
      GROUP BY e.category
      ORDER BY count DESC, e.category ASC`,
    range.start,
    range.end,
  );
}

export type MoneyFlow = { spent: number; received: number; unclear: number };

/**
 * The period in three figures, kept apart on purpose. One number covering both
 * directions is the bug this column exists to fix, and an amount the entry
 * never gave a direction to belongs in neither - so it is reported on its own
 * rather than folded into spending.
 */
export async function moneyFlow(range: DateRange): Promise<MoneyFlow> {
  const db = await getDatabase();
  const row = await db.first<MoneyFlow>(
    `SELECT
       COALESCE(SUM(CASE WHEN e.amount_direction = 'spent'    THEN e.amount END), 0) AS spent,
       COALESCE(SUM(CASE WHEN e.amount_direction = 'received' THEN e.amount END), 0) AS received,
       COALESCE(SUM(CASE WHEN e.amount_direction IS NULL      THEN e.amount END), 0) AS unclear
       FROM events e JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ? AND ${COUNTABLE}`,
    range.start,
    range.end,
  );
  return row ?? { spent: 0, received: 0, unclear: 0 };
}

export type ExpenseSlice = { expenseCategory: ExpenseCategory; total: number; count: number };

/**
 * What the money was for, one direction at a time. Direction is a parameter
 * rather than two near-identical functions: spent and received are the same
 * question asked of opposite halves of one column.
 *
 * A row whose purpose was never established comes back as the fallback rather
 * than being dropped. Money that exists but is missing from the breakdown
 * makes the total disagree with the sum of its parts, and nothing on screen
 * explains why.
 */
export async function spendByExpense(
  range: DateRange,
  direction: AmountDirection,
): Promise<ExpenseSlice[]> {
  const db = await getDatabase();
  const rows = await db.all<{ expense_category: string; total: number; count: number }>(
    `SELECT COALESCE(e.expense_category, ?) AS expense_category,
            SUM(e.amount) AS total, COUNT(*) AS count
       FROM events e JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ?
        AND ${COUNTABLE} AND e.amount_direction = ?
      GROUP BY COALESCE(e.expense_category, ?)
      ORDER BY total DESC`,
    FALLBACK_EXPENSE,
    range.start,
    range.end,
    direction,
    FALLBACK_EXPENSE,
  );
  return rows.map((row) => ({
    expenseCategory: row.expense_category as ExpenseCategory,
    total: row.total,
    count: row.count,
  }));
}

export type ExpenseLine = {
  id: number;
  entryUid: string;
  action: string;
  amount: number;
  date: LocalDate;
  entityName: string | null;
  sourceText: string;
};

/** Every individual amount behind one slice, newest first. */
export async function listExpenses(
  range: DateRange,
  direction: AmountDirection,
  expenseCategory: ExpenseCategory,
): Promise<ExpenseLine[]> {
  const db = await getDatabase();
  const rows = await db.all<{
    id: number;
    uid: string;
    action: string;
    amount: number;
    event_date: string;
    name: string | null;
    source_text: string;
  }>(
    `SELECT e.id, en.uid, e.action, e.amount, e.event_date, ent.name, e.source_text
       FROM events e
       JOIN entries en ON en.id = e.entry_id
       LEFT JOIN entities ent ON ent.id = e.entity_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ?
        AND ${COUNTABLE} AND e.amount_direction = ?
        AND COALESCE(e.expense_category, ?) = ?
      ORDER BY e.event_date DESC, e.id DESC`,
    range.start,
    range.end,
    direction,
    FALLBACK_EXPENSE,
    expenseCategory,
  );
  return rows.map((row) => ({
    id: row.id,
    entryUid: row.uid,
    action: row.action,
    amount: row.amount,
    date: row.event_date,
    entityName: row.name,
    sourceText: row.source_text,
  }));
}

export type DayMoney = { date: LocalDate; spent: number; received: number };

/**
 * The month as a ledger rather than one figure. A total says how much went
 * out; this says which days it went out on, which is the question anyone
 * actually asks of their own spending.
 *
 * Only days that saw money: a row of zeroes for every quiet day buries the
 * days that matter under the days that did not.
 */
export async function moneyByDay(range: DateRange): Promise<DayMoney[]> {
  const db = await getDatabase();
  return db.all<DayMoney>(
    `SELECT e.event_date AS date,
            COALESCE(SUM(CASE WHEN e.amount_direction = 'spent'    THEN e.amount END), 0) AS spent,
            COALESCE(SUM(CASE WHEN e.amount_direction = 'received' THEN e.amount END), 0) AS received
       FROM events e JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ? AND ${COUNTABLE}
      GROUP BY e.event_date
     HAVING spent > 0 OR received > 0
      ORDER BY e.event_date DESC`,
    range.start,
    range.end,
  );
}

export type DayCount = { date: LocalDate; count: number };

/**
 * How many entries were written on each day of a range.
 *
 * Only days that have one. The chart lines them up against seven fixed columns
 * itself, because a day with nothing written is a zero on the chart and an
 * absent row here - and the chart is the only place that difference matters.
 */
export async function entriesByDay(range: DateRange): Promise<DayCount[]> {
  const db = await getDatabase();
  return db.all<DayCount>(
    `SELECT entry_date AS date, COUNT(*) AS count
       FROM entries
      WHERE status != 'deleted' AND entry_date BETWEEN ? AND ?
      GROUP BY entry_date
      ORDER BY entry_date`,
    range.start,
    range.end,
  );
}

/** Days in the range that have any writing at all. Feeds the week strip. */
export async function daysWritten(range: DateRange): Promise<Set<LocalDate>> {
  const db = await getDatabase();
  const rows = await db.all<{ date: string }>(
    `SELECT DISTINCT entry_date AS date FROM entries
      WHERE status != 'deleted' AND entry_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );
  return new Set(rows.map((row) => row.date));
}

export type DayCategory = { date: LocalDate; category: Category };

/**
 * The category that ran through each day, for the calendar's dots.
 *
 * Derived rather than stored: an entry has no category of its own - categories
 * live on events - and inventing one to colour a dot with would be a claim the
 * data does not support. A day whose entries are not summarized yet appears
 * nowhere here and keeps a neutral dot, which is the honest answer.
 *
 * Ties break alphabetically so the same day always draws the same colour
 * rather than flickering between two on each read.
 */
export async function listDayCategories(range: DateRange): Promise<DayCategory[]> {
  const db = await getDatabase();
  const rows = await db.all<{ date: string; category: Category }>(
    `SELECT en.entry_date AS date, e.category, COUNT(*) AS hits
       FROM events e JOIN entries en ON en.id = e.entry_id
      WHERE ${LIVE} AND en.entry_date BETWEEN ? AND ?
      GROUP BY en.entry_date, e.category
      ORDER BY en.entry_date, hits DESC, e.category ASC`,
    range.start,
    range.end,
  );

  // The first row per date wins; the ORDER BY already put the most frequent
  // category first within each day.
  const seen = new Map<string, Category>();
  for (const row of rows) {
    if (!seen.has(row.date)) seen.set(row.date, row.category);
  }
  return [...seen].map(([date, category]) => ({ date, category }));
}

export type EntityCount = { id: number; name: string; count: number };

export async function topEntities(range: DateRange, limit = 8): Promise<EntityCount[]> {
  const db = await getDatabase();
  return db.all<EntityCount>(
    `SELECT ent.id, ent.name, COUNT(*) AS count
       FROM events e
       JOIN entries en ON en.id = e.entry_id
       JOIN entities ent ON ent.id = e.entity_id
      WHERE ${LIVE} AND e.event_date BETWEEN ? AND ?
      GROUP BY ent.id
      ORDER BY count DESC, ent.last_seen_at DESC
      LIMIT ?`,
    range.start,
    range.end,
    limit,
  );
}

export type TagCount = { name: string; count: number };

export async function topTags(range: DateRange, limit = 12): Promise<TagCount[]> {
  const db = await getDatabase();
  return db.all<TagCount>(
    `SELECT t.name, COUNT(*) AS count
       FROM entry_tags et
       JOIN tags t ON t.id = et.tag_id
       JOIN entries en ON en.id = et.entry_id
      WHERE ${LIVE} AND en.entry_date BETWEEN ? AND ?
      GROUP BY t.id
      ORDER BY count DESC, t.name
      LIMIT ?`,
    range.start,
    range.end,
    limit,
  );
}

/**
 * The first day there is anything to count.
 *
 * Read from the diary rather than hardcoded. Its predecessor carried a
 * constant for this, and the moment an entry could be given an earlier date by
 * hand the constant was wrong - the drill-down's date strip clamped to it and
 * showed nothing for a month that plainly had spending in it
 * (docs/lessons.md, 11).
 */
export async function firstEntryDate(): Promise<LocalDate | null> {
  const db = await getDatabase();
  const row = await db.first<{ first: string | null }>(
    `SELECT MIN(entry_date) AS first FROM entries WHERE status != 'deleted'`,
  );
  return row?.first ?? null;
}

export type PersonCount = {
  id: number;
  name: string;
  /** Times this person appears, across every entry. */
  count: number;
  lastSeen: LocalDate;
};

/**
 * The people in your diary, by how often they come up.
 *
 * Two things count as coming up, and they are unioned rather than added: an
 * event the model pulled out of an entry, and an `@name` you typed yourself.
 * A day where both happened is one day - adding them would count the same
 * afternoon twice and put whoever the model talks about most at the top.
 *
 * All-time rather than by month. A month is the right window for counting what
 * you wrote; it is the wrong one for who is in your life, and a card that drops
 * your mother because it is the third of the month is telling you something
 * false.
 *
 * Only `person` entities. The table holds places, vehicles and projects on the
 * same terms, and they are not people.
 */
export async function topPeople(limit = 6): Promise<PersonCount[]> {
  const db = await getDatabase();
  return db.all<PersonCount>(
    `WITH appearances AS (
         SELECT e.entity_id AS entity_id, en.entry_date AS date
           FROM events e
           JOIN entries en ON en.id = e.entry_id
          WHERE ${LIVE} AND e.entity_id IS NOT NULL
         UNION
         SELECT m.entity_id AS entity_id, en.entry_date AS date
           FROM entry_mentions m
           JOIN entries en ON en.id = m.entry_id
          WHERE ${LIVE}
       )
       SELECT ent.id, ent.name, COUNT(*) AS count, MAX(a.date) AS lastSeen
         FROM appearances a
         JOIN entities ent ON ent.id = a.entity_id
        WHERE ent.type = 'person'
        GROUP BY ent.id
        ORDER BY count DESC, lastSeen DESC
        LIMIT ?`,
    limit,
  );
}

/** How many people have been named altogether, for the line under the list. */
export async function countPeople(): Promise<number> {
  const db = await getDatabase();
  const row = await db.first<{ total: number }>(
    `SELECT COUNT(DISTINCT id) AS total FROM (
         SELECT ent.id AS id
           FROM events e
           JOIN entries en ON en.id = e.entry_id
           JOIN entities ent ON ent.id = e.entity_id
          WHERE ${LIVE} AND ent.type = 'person'
         UNION
         SELECT ent.id AS id
           FROM entry_mentions m
           JOIN entries en ON en.id = m.entry_id
           JOIN entities ent ON ent.id = m.entity_id
          WHERE ${LIVE} AND ent.type = 'person'
       )`,
  );
  return row?.total ?? 0;
}

export type PersonDetail = PersonCount & {
  /** The portable key: the same person is the same string on any machine. */
  canonical: string;
  firstSeen: LocalDate;
};

/** One person, with enough about them to fill a page. */
export async function getPerson(id: number): Promise<PersonDetail | null> {
  const db = await getDatabase();
  return db.first<PersonDetail>(
    `WITH appearances AS (
         SELECT e.entity_id AS entity_id, en.entry_date AS date
           FROM events e
           JOIN entries en ON en.id = e.entry_id
          WHERE ${LIVE} AND e.entity_id = ?
         UNION
         SELECT m.entity_id AS entity_id, en.entry_date AS date
           FROM entry_mentions m
           JOIN entries en ON en.id = m.entry_id
          WHERE ${LIVE} AND m.entity_id = ?
       )
       SELECT ent.id, ent.name, ent.canonical_name AS canonical,
              COUNT(*) AS count, MAX(a.date) AS lastSeen, MIN(a.date) AS firstSeen
         FROM appearances a
         JOIN entities ent ON ent.id = a.entity_id
        GROUP BY ent.id`,
    id,
    id,
  );
}

/** The entries a person appears in, newest first. */
export async function entriesForPerson(
  id: number,
  limit = 40,
): Promise<{ uid: string; date: LocalDate; title: string | null; summary: string | null }[]> {
  const db = await getDatabase();
  return db.all<{ uid: string; date: LocalDate; title: string | null; summary: string | null }>(
    `SELECT DISTINCT en.uid, en.entry_date AS date, en.title, en.summary
       FROM entries en
      WHERE ${LIVE} AND (
        en.id IN (SELECT entry_id FROM events WHERE entity_id = ?)
        OR en.id IN (SELECT entry_id FROM entry_mentions WHERE entity_id = ?)
      )
      ORDER BY en.entry_date DESC
      LIMIT ?`,
    id,
    id,
    limit,
  );
}

/** The canonical names of everyone listed, so a page can find their pictures. */
export async function peopleCanonicals(ids: number[]): Promise<Map<number, string>> {
  if (ids.length === 0) return new Map();
  const db = await getDatabase();
  const rows = await db.all<{ id: number; canonical: string }>(
    `SELECT id, canonical_name AS canonical FROM entities
      WHERE id IN (${ids.map(() => '?').join(',')})`,
    ...ids,
  );
  return new Map(rows.map((row) => [row.id, row.canonical]));
}
