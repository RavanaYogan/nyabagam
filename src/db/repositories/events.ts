import 'server-only';

import type { Category } from '@/constants/categories';
import type { ExpenseCategory } from '@/constants/expenses';
import { getDatabase } from '@/db/database';
import type { LocalDate } from '@/lib/date';

export type AmountDirection = 'spent' | 'received';
export type TimeGranularity = 'exact' | 'period' | 'none';
export type Period = 'morning' | 'afternoon' | 'evening' | 'night';
export type EntityType =
  | 'person'
  | 'place'
  | 'vehicle'
  | 'object'
  | 'project'
  | 'organization'
  | 'activity'
  | 'animal';

export type EventRecord = {
  id: number;
  entryId: number;
  entityId: number | null;
  entityName: string | null;
  action: string;
  category: Category;
  amount: number | null;
  /** Null when the entry did not make the direction clear. Never guessed. */
  amountDirection: AmountDirection | null;
  expenseCategory: ExpenseCategory | null;
  currency: string | null;
  eventDate: LocalDate;
  /** Whether the writer actually named a day, or this is the entry's own date. */
  eventDateStated: boolean;
  timeValue: string | null;
  timeGranularity: TimeGranularity;
  period: Period | null;
  sourceText: string;
  isUserVerified: boolean;
};

/** What extraction produces, before it has been given an entity row. */
export type ExtractedEvent = {
  action: string;
  category: Category;
  amount: number | null;
  amountDirection: AmountDirection | null;
  expenseCategory: ExpenseCategory | null;
  currency: string | null;
  eventDate: LocalDate;
  eventDateStated: boolean;
  timeValue: string | null;
  timeGranularity: TimeGranularity;
  period: Period | null;
  sourceText: string;
  confidence: number | null;
  entityName: string | null;
  entityType: EntityType | null;
};

type EventRow = {
  id: number;
  entry_id: number;
  entity_id: number | null;
  entity_name: string | null;
  action: string;
  category: Category;
  amount: number | null;
  amount_direction: AmountDirection | null;
  expense_category: ExpenseCategory | null;
  currency: string | null;
  event_date: string;
  event_date_stated: number;
  time_value: string | null;
  time_granularity: TimeGranularity;
  period: Period | null;
  source_text: string;
  is_user_verified: number;
};

const SELECT = `
  e.id, e.entry_id, e.entity_id, en.name AS entity_name, e.action, e.category,
  e.amount, e.amount_direction, e.expense_category, e.currency,
  e.event_date, e.event_date_stated, e.time_value, e.time_granularity,
  e.period, e.source_text, e.is_user_verified
`;

function toEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    entryId: row.entry_id,
    entityId: row.entity_id,
    entityName: row.entity_name,
    action: row.action,
    category: row.category,
    amount: row.amount,
    amountDirection: row.amount_direction,
    expenseCategory: row.expense_category,
    currency: row.currency,
    eventDate: row.event_date,
    eventDateStated: row.event_date_stated === 1,
    timeValue: row.time_value,
    timeGranularity: row.time_granularity,
    period: row.period,
    sourceText: row.source_text,
    isUserVerified: row.is_user_verified === 1,
  };
}

export async function listEventsForEntry(entryId: number): Promise<EventRecord[]> {
  const db = await getDatabase();
  const rows = await db.all<EventRow>(
    `SELECT ${SELECT} FROM events e
     LEFT JOIN entities en ON en.id = e.entity_id
     WHERE e.entry_id = ?
     ORDER BY e.id`,
    entryId,
  );
  return rows.map(toEvent);
}

/**
 * Replaces an entry's extracted events, keeping the ones a person corrected.
 * `is_user_verified = 1` means someone fixed the machine, and reprocessing
 * must not undo that.
 */
export async function replaceEventsForEntry(
  entryId: number,
  events: ExtractedEvent[],
  resolveEntity: (name: string, type: EntityType) => Promise<number>,
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  // Entity resolution happens before the transaction: each resolve is itself a
  // read plus a write, and nesting them would hold the write lock across the
  // whole batch.
  const resolved = await Promise.all(
    events.map(async (event) => ({
      event,
      entityId: event.entityName
        ? await resolveEntity(event.entityName, event.entityType ?? 'object')
        : null,
    })),
  );

  await db.transaction(async () => {
    await db.run('DELETE FROM events WHERE entry_id = ? AND is_user_verified = 0', entryId);

    for (const { event, entityId } of resolved) {
      // An amount always carries its unit, or the schema rejects it and the
      // row would be invisible in every money total. Single currency by
      // design: an amount on file is rupees.
      const currency = event.amount === null ? null : (event.currency ?? 'INR');

      await db.run(
        `INSERT INTO events (entry_id, entity_id, action, category, amount, amount_direction,
                             expense_category, currency, event_date, event_date_stated,
                             time_value, time_granularity, period, source_text,
                             confidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        entryId,
        entityId,
        event.action,
        event.category,
        event.amount,
        event.amountDirection,
        event.expenseCategory,
        currency,
        event.eventDate,
        event.eventDateStated,
        event.timeValue,
        event.timeGranularity,
        event.period,
        event.sourceText,
        event.confidence,
        now,
      );
    }
  });
}

export type EventPatch = {
  action?: string;
  category?: Category;
  amount?: number | null;
  amountDirection?: AmountDirection | null;
  expenseCategory?: ExpenseCategory | null;
  timeGranularity?: TimeGranularity;
  timeValue?: string | null;
  period?: Period | null;
};

/**
 * A hand edit always sets `is_user_verified = 1`, which is what protects the
 * row the next time the entry is processed.
 */
export async function updateEvent(id: number, patch: EventPatch): Promise<void> {
  const db = await getDatabase();
  const sets: string[] = [];
  const values: (string | number | null)[] = [];

  const push = (column: string, value: string | number | null) => {
    sets.push(`${column} = ?`);
    values.push(value);
  };

  if (patch.action !== undefined) push('action', patch.action);
  if (patch.category !== undefined) push('category', patch.category);
  if (patch.amount !== undefined) {
    push('amount', patch.amount);
    // Editing a row into having an amount but leaving the currency null makes
    // it invisible in the totals for a reason nobody can see - and the schema
    // would reject it anyway.
    push('currency', patch.amount === null ? null : 'INR');
  }
  if (patch.amountDirection !== undefined) push('amount_direction', patch.amountDirection);
  if (patch.expenseCategory !== undefined) push('expense_category', patch.expenseCategory);
  if (patch.timeGranularity !== undefined) push('time_granularity', patch.timeGranularity);
  if (patch.timeValue !== undefined) push('time_value', patch.timeValue);
  if (patch.period !== undefined) push('period', patch.period);

  push('is_user_verified', 1);
  values.push(id);

  await db.run(`UPDATE events SET ${sets.join(', ')} WHERE id = ?`, ...values);
}

/**
 * The times the diary itself says you got up.
 *
 * Only events with an EXACT time - an hour the entry actually named. A
 * "morning" period is not a wake-up time, and turning one into 07:00 would be
 * the app inventing the number a habit is measured by.
 *
 * Matched on the action, which is the model's short phrase for what happened
 * ("woke up", "got up at 5:40"). The earliest such time on a day wins: writing
 * about waking twice is writing about waking once and then getting up again.
 */
export async function listStatedWakeups(): Promise<{ date: LocalDate; time: string }[]> {
  const db = await getDatabase();
  return db.all<{ date: LocalDate; time: string }>(
    `SELECT e.event_date AS date, MIN(e.time_value) AS time
       FROM events e
       JOIN entries en ON en.id = e.entry_id
      WHERE en.status != 'deleted'
        AND e.time_granularity = 'exact'
        AND e.time_value IS NOT NULL
        AND (
          LOWER(e.action) LIKE '%woke%'
          OR LOWER(e.action) LIKE '%wake%'
          OR LOWER(e.action) LIKE '%got up%'
          OR LOWER(e.action) LIKE '%getting up%'
          OR LOWER(e.action) LIKE '%get up%'
        )
      GROUP BY e.event_date
      ORDER BY e.event_date DESC`,
  );
}
