import 'server-only';

import { getDatabase } from '@/db/database';
import { expenseMeta } from '@/constants/expenses';
import { formatAmount, formatDayMonth, formatEventTime, type LocalDate } from '@/lib/date';
import type { StructuredQuery } from '@/server/search/parser';
import type { Answer, AnswerSource } from '@/types/answer';

/**
 * Tier 1's answer layer. Every sentence here is a format string over rows
 * that SQL counted, so an answer cannot contain a number the database did
 * not produce. No model is called, and none is needed.
 */

type Where = { clause: string; params: (string | number)[] };

/** Filters over `events`, used by count, sum and last. */
function eventWhere(query: StructuredQuery): Where {
  const clauses = ["en.status != 'deleted'"];
  const params: (string | number)[] = [];

  if (query.entity) {
    clauses.push('e.entity_id = ?');
    params.push(query.entity.id);
  }
  if (query.category) {
    clauses.push('e.category = ?');
    params.push(query.category);
  }
  // What the money was FOR, which is a different question from what the day
  // was about. "How much on fuel" is this; "how much on maintenance" is the
  // one above. Asking either should work.
  if (query.expense) {
    clauses.push('e.expense_category = ?');
    params.push(query.expense);
  }
  if (query.tag) {
    clauses.push(
      `e.entry_id IN (SELECT et.entry_id FROM entry_tags et
                      JOIN tags t ON t.id = et.tag_id WHERE t.name = ?)`,
    );
    params.push(query.tag);
  }
  if (query.range) {
    clauses.push('e.event_date BETWEEN ? AND ?');
    params.push(query.range.start, query.range.end);
  }

  return { clause: clauses.join(' AND '), params };
}

/** Filters over `entries`, used by list. */
function entryWhere(query: StructuredQuery): Where {
  const clauses = ["en.status != 'deleted'"];
  const params: (string | number)[] = [];

  if (query.entity) {
    clauses.push('en.id IN (SELECT e.entry_id FROM events e WHERE e.entity_id = ?)');
    params.push(query.entity.id);
  }
  if (query.category) {
    clauses.push('en.id IN (SELECT e.entry_id FROM events e WHERE e.category = ?)');
    params.push(query.category);
  }
  if (query.tag) {
    clauses.push(
      `en.id IN (SELECT et.entry_id FROM entry_tags et
                 JOIN tags t ON t.id = et.tag_id WHERE t.name = ?)`,
    );
    params.push(query.tag);
  }
  if (query.range) {
    clauses.push('en.entry_date BETWEEN ? AND ?');
    params.push(query.range.start, query.range.end);
  }

  return { clause: clauses.join(' AND '), params };
}

/** What the answer is about, in the user's own words where possible. */
function subject(query: StructuredQuery): string {
  if (query.entity) return query.entity.name;
  if (query.expense) return expenseMeta(query.expense).label.toLowerCase();
  if (query.tag) return query.tag;
  if (query.category) return query.category;
  return 'anything';
}

/**
 * "today" and "yesterday" are already adverbs. "in today" is the phrasing that
 * makes an answer read as machine output rather than a reply.
 */
const BARE_LABELS = new Set(['today', 'yesterday']);

/**
 * " on fuel", or nothing at all when the question named no subject.
 *
 * Without this a bare "how much did I spend today" answered "₹5,300 on
 * anything today", which is the sentence of something that has not understood
 * the question - even though it had, and the number was right.
 */
function onSubject(query: StructuredQuery): string {
  const named = subject(query);
  return named === 'anything' ? '' : ` on ${named}`;
}

/** "for fuel", same rule. */
function forSubject(query: StructuredQuery): string {
  const named = subject(query);
  return named === 'anything' ? '' : ` for ${named}`;
}

function when(query: StructuredQuery): string {
  if (!query.range) return '';
  return BARE_LABELS.has(query.range.label) ? ` ${query.range.label}` : ` in ${query.range.label}`;
}

type SourceRow = {
  entry_uid: string;
  entry_date: string;
  title: string | null;
  snippet: string | null;
};

/**
 * One chip per entry, however many events it contributed.
 *
 * These rows are events, and a day with five amounts on it produced five rows
 * for one entry - so an answer that said "across 1 entry" arrived with five
 * identical chips under it, which reads as the app having found five days and
 * not being able to count. The first row wins because it is the closest match
 * the ordering found.
 */
function toSources(rows: SourceRow[]): AnswerSource[] {
  const seen = new Set<string>();
  const sources: AnswerSource[] = [];

  for (const row of rows) {
    if (seen.has(row.entry_uid)) continue;
    seen.add(row.entry_uid);
    sources.push({
      entryUid: row.entry_uid,
      entryDate: row.entry_date,
      title: row.title,
      snippet: row.snippet,
    });
  }

  return sources;
}

const SOURCE_LIMIT = 6;

async function countAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}`,
    ...where.params,
  );
  const total = row?.total ?? 0;

  const rows = await db.all<SourceRow>(
    `SELECT en.uid AS entry_uid, en.entry_date, en.title, e.source_text AS snippet
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}
     ORDER BY e.event_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  const noun = total === 1 ? 'time' : 'times';
  return {
    text:
      total === 0
        ? `Nothing about ${subject(query)}${when(query)}.`
        : `${subject(query)} comes up ${total} ${noun}${when(query)}.`,
    sources: toSources(rows),
    tier: 1,
  };
}

async function sumAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  // Only events that carry an amount. "spent a lot" has none, and counting
  // it as zero would be inventing a number the writer never wrote.
  //
  // Spending only. Summing every amount regardless of direction reported a
  // credited salary as money the user had spent - wrong by twice the amount,
  // and stated with all the confidence of a number SQL counted.
  const row = await db.first<{
    total: number | null;
    entries: number;
    received: number | null;
    receivedEntries: number;
    unclear: number | null;
  }>(
    `SELECT SUM(CASE WHEN e.amount_direction = 'spent' THEN e.amount END) AS total,
            COUNT(DISTINCT CASE WHEN e.amount_direction = 'spent' THEN e.entry_id END) AS entries,
            SUM(CASE WHEN e.amount_direction = 'received' THEN e.amount END) AS received,
            COUNT(DISTINCT CASE WHEN e.amount_direction = 'received' THEN e.entry_id END)
              AS receivedEntries,
            SUM(CASE WHEN e.amount_direction IS NULL THEN e.amount END) AS unclear
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.amount IS NOT NULL`,
    ...where.params,
  );

  const total = row?.total ?? null;
  const entries = row?.entries ?? 0;
  const received = row?.received ?? null;
  const unclear = row?.unclear ?? null;
  const receivedEntries = row?.receivedEntries ?? 0;

  const rows = await db.all<SourceRow>(
    `SELECT en.uid AS entry_uid, en.entry_date, en.title, e.source_text AS snippet
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.amount IS NOT NULL
     ORDER BY e.event_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  /*
   * The question said which way the money went, so the answer is about that
   * way. "What was the salary I received this month" used to be answered with
   * what had been SPENT - or, when nothing had, with "no amounts written
   * down" while the salary sat in the entry it was read from.
   */
  if (query.direction === 'received') {
    if (received === null) {
      return {
        text: `Nothing came in${onSubject(query)}${when(query)}.`,
        sources: toSources(rows),
        tier: 1,
      };
    }
    const acrossIn = receivedEntries === 1 ? '1 entry' : `${receivedEntries} entries`;
    return {
      text: `${formatAmount(received)} came in${onSubject(query)}${when(query)}, across ${acrossIn}.`,
      sources: toSources(rows),
      tier: 1,
    };
  }

  if (total === null) {
    // Money was written down, just none of it going out. Saying "no amounts"
    // while the entries plainly contain some reads as the app being wrong.
    if (received !== null) {
      return {
        text: `Nothing spent${onSubject(query)}${when(query)}, but ${formatAmount(received)} came in.`,
        sources: toSources(rows),
        tier: 1,
      };
    }
    if (unclear !== null) {
      return {
        text: `${formatAmount(unclear)} written down${forSubject(query)}${when(query)}, but the entries do not say whether it went out or came in.`,
        sources: toSources(rows),
        tier: 1,
      };
    }
    return {
      text: `No amounts written down${forSubject(query)}${when(query)}.`,
      sources: toSources(rows),
      tier: 1,
    };
  }

  const across = entries === 1 ? '1 entry' : `${entries} entries`;
  const alsoIn = received !== null ? ` ${formatAmount(received)} came in.` : '';
  return {
    text: `${formatAmount(total)} spent${onSubject(query)}${when(query)}, across ${across}.${alsoIn}`,
    sources: toSources(rows),
    tier: 1,
  };
}

async function lastAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.first<SourceRow & { event_date: string; action: string }>(
    `SELECT en.uid AS entry_uid, en.entry_date, en.title, e.source_text AS snippet,
            e.event_date, e.action
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}
     ORDER BY e.event_date DESC, e.id DESC
     LIMIT 1`,
    ...where.params,
  );

  if (!row) {
    return {
      text: `Nothing about ${subject(query)}${when(query)}.`,
      sources: [],
      tier: 1,
    };
  }

  return {
    text: `${formatDayMonth(row.event_date as LocalDate)} — ${row.action}.`,
    sources: toSources([row]),
    tier: 1,
  };
}

async function listAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = entryWhere(query);

  const rows = await db.all<SourceRow>(
    `SELECT en.uid AS entry_uid, en.entry_date, en.title, en.summary AS snippet
     FROM entries en
     WHERE ${where.clause}
     ORDER BY en.entry_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  const count = await db.first<{ total: number }>(
    `SELECT COUNT(*) AS total FROM entries en WHERE ${where.clause}`,
    ...where.params,
  );
  const total = count?.total ?? 0;

  const noun = total === 1 ? 'entry' : 'entries';
  return {
    text:
      total === 0
        ? `Nothing about ${subject(query)}${when(query)}.`
        : `${total} ${noun} about ${subject(query)}${when(query)}.`,
    sources: toSources(rows),
    tier: 1,
  };
}

type TimeRow = SourceRow & {
  event_date: string;
  action: string;
  time_value: string | null;
  period: string | null;
  time_granularity: string;
};

/**
 * A time question is only answerable when a time was actually written down.
 * Null rather than "no time recorded": the words may still be in the entry
 * itself, and saying nothing here lets a tier that can read it try.
 */
async function timeAnswer(query: StructuredQuery): Promise<Answer | null> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.first<TimeRow>(
    `SELECT en.uid AS entry_uid, en.entry_date, en.title, e.source_text AS snippet,
            e.event_date, e.action, e.time_value, e.period, e.time_granularity
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.time_granularity != 'none'
     ORDER BY e.event_date DESC, e.id DESC
     LIMIT 1`,
    ...where.params,
  );

  if (!row) return null;

  // A clock only when the writer wrote a clock. "Evening" stays evening.
  const time = formatEventTime({
    timeGranularity: row.time_granularity as 'exact' | 'period' | 'none',
    timeValue: row.time_value,
    period: row.period,
  });
  if (!time) return null;

  return {
    text: `${time}, on ${formatDayMonth(row.event_date as LocalDate)} — ${row.action}.`,
    sources: toSources([row]),
    tier: 1,
  };
}

/** Null means tier 1 declines, and the question escalates. */
export function answerFromSql(query: StructuredQuery): Promise<Answer | null> {
  switch (query.intent) {
    case 'count':
      return countAnswer(query);
    case 'sum':
      return sumAnswer(query);
    case 'last':
      return lastAnswer(query);
    case 'list':
      return listAnswer(query);
    case 'time':
      return timeAnswer(query);
    default:
      // An intent this build does not know how to answer. Declining sends the
      // question up a tier, which is the right outcome - answering it with
      // whichever branch happened to be last would be worse than saying no.
      return Promise.resolve(null);
  }
}
