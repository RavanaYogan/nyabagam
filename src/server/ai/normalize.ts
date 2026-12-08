import { isCategory, FALLBACK_CATEGORY, type Category } from '@/constants/categories';
import { isExpenseCategory, type ExpenseCategory } from '@/constants/expenses';
import type {
  AmountDirection,
  EntityType,
  ExtractedEvent,
  Period,
  TimeGranularity,
} from '@/db/repositories/events';
import { NO_AMOUNT, UNSPECIFIED, type ModelEvent, type ModelResponse } from '@/server/ai/schema';

/**
 * Turning what the model said into what the database will hold.
 *
 * This is the boundary, and it is the last place that can refuse to invent
 * something. The prompt asks the model not to; this enforces it regardless,
 * because a prompt is a request and a boundary is a guarantee.
 */

const PERIODS: readonly string[] = ['morning', 'afternoon', 'evening', 'night'];
const ENTITY_TYPES: readonly string[] = [
  'person',
  'place',
  'vehicle',
  'object',
  'project',
  'organization',
  'activity',
  'animal',
];

/** The sentinel, empty, and whitespace all mean the same thing: no value. */
function text(value: string): string | null {
  const cleaned = value.trim();
  if (cleaned.length === 0 || cleaned.toLowerCase() === UNSPECIFIED) return null;
  return cleaned;
}

/**
 * A date the model could not resolve must not become a guess.
 *
 * The prompt asks for YYYY-MM-DD, and the model still returns "12th", "today"
 * or "last Sunday" often enough to matter. Every range query filters on this
 * column, so a row holding "12th" matches no range that exists and is counted
 * nowhere - not wrong, invisible, which is worse because nothing says so.
 */
function isoDate(value: string): string | null {
  const cleaned = text(value);
  if (cleaned === null) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(cleaned) ? cleaned : null;
}

function normalizeEvent(event: ModelEvent, entryDate: string): ExtractedEvent {
  const amount = event.amount === NO_AMOUNT || event.amount < 0 ? null : event.amount;

  const rawPeriod = (text(event.period) ?? '').toLowerCase();
  let period: Period | null = PERIODS.includes(rawPeriod) ? (rawPeriod as Period) : null;
  let timeValue = text(event.time_value);
  let granularity = event.time_granularity as TimeGranularity;

  // The model is told never to invent precision; enforced here too. A
  // granularity is only honoured when the value backing it actually survived,
  // or the UI would show a clock face with nothing behind it.
  if (granularity === 'exact' && !timeValue) granularity = period ? 'period' : 'none';
  if (granularity === 'period' && !period) granularity = 'none';
  if (granularity !== 'exact') timeValue = null;
  if (granularity !== 'period') period = null;

  // Direction means nothing without an amount, and only the two words are
  // accepted. Anything else is money whose direction was never established -
  // and guessing "spent" is how a credited salary gets subtracted from a month.
  const rawDirection = (text(event.amount_direction) ?? '').toLowerCase();
  const amountDirection: AmountDirection | null =
    amount !== null && (rawDirection === 'spent' || rawDirection === 'received')
      ? (rawDirection as AmountDirection)
      : null;

  // What the money was for, on the same terms. An unrecognised purpose becomes
  // null rather than 'other': 'other' claims the entry said something that did
  // not fit, and the screen shows a null as Uncategorised anyway.
  const rawExpense = (text(event.expense_category) ?? '').toLowerCase();
  const expenseCategory: ExpenseCategory | null =
    amount !== null && isExpenseCategory(rawExpense) ? rawExpense : null;

  const entityName = text(event.entity_name);
  const rawEntityType = (text(event.entity_type) ?? '').toLowerCase();

  const statedDate = isoDate(event.event_date);

  return {
    action: event.action.trim(),
    category: isCategory(event.category) ? (event.category as Category) : FALLBACK_CATEGORY,
    entityName,
    // A type without a name describes nothing.
    entityType: entityName && ENTITY_TYPES.includes(rawEntityType)
      ? (rawEntityType as EntityType)
      : entityName
        ? 'object'
        : null,
    amount,
    amountDirection,
    expenseCategory,
    // Single currency by design. Any amount written is rupees, however it was
    // written - a fixed property of the app rather than something inferred, so
    // it invents nothing: the amount is still only set when a number was there.
    currency: amount !== null ? 'INR' : null,
    // No day stated means the entry's own date, which the writer did write.
    eventDate: statedDate ?? entryDate,
    // ...and this records which of those two it was, so moving an entry later
    // moves only the events that were following it rather than the ones the
    // writer dated by hand.
    eventDateStated: statedDate !== null,
    timeValue,
    timeGranularity: granularity,
    period,
    sourceText: event.source_text.trim(),
    confidence: Math.max(0, Math.min(1, event.confidence)),
  };
}

export type Extraction = {
  titles: string[];
  summary: string;
  cleanedText: string;
  tags: string[];
  /** What was built, from a "Task:" line. Usually empty. */
  tasks: string[];
  events: ExtractedEvent[];
};

export function normalize(response: ModelResponse, entryDate: string): Extraction {
  return {
    titles: response.titles.map((title) => title.trim()).filter(Boolean).slice(0, 3),
    summary: response.summary.trim(),
    cleanedText: response.cleaned_text.trim(),
    tags: [
      ...new Set(response.tags.map((tag) => tag.trim().toLowerCase()).filter(Boolean)),
    ].sort(),
    // The writer's own words, in the order written. Blanks dropped, nothing
    // reworded - a task is a note, not a sentence to be tidied.
    tasks: response.tasks.map((task) => task.trim()).filter(Boolean),
    // An event with no action or no source span is not auditable and is not
    // kept. source_text is what makes a derived fact checkable against what
    // was actually written.
    events: response.events
      .filter((event) => event.action.trim() && event.source_text.trim())
      .map((event) => normalizeEvent(event, entryDate)),
  };
}
