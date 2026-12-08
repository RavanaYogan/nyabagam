import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

import { CATEGORIES } from '@/constants/categories';
import { EXPENSE_CATEGORIES } from '@/constants/expenses';

/**
 * What the model is asked to return, and what is accepted back.
 *
 * Two descriptions of the same shape, deliberately:
 *
 *   RESPONSE_SCHEMA constrains generation. Gemini will produce JSON matching
 *   it, which removes a whole class of parse failures.
 *
 *   ModelResponse validates what actually arrived. A schema the model is
 *   *asked* to follow is not the same as one it *did* follow, and this data
 *   goes straight into the database - so it is checked rather than trusted.
 *
 * Every field is required and nothing is nullable. The model is told to use
 * the string "unspecified" and the number -1 for absent values instead,
 * because optional fields in a generation schema come back omitted in
 * inconsistent ways, and a sentinel that is always present is easier to
 * reason about than a key that sometimes is not.
 */

export const UNSPECIFIED = 'unspecified';
export const NO_AMOUNT = -1;

const ENTITY_TYPES = [
  'person',
  'place',
  'vehicle',
  'object',
  'project',
  'organization',
  'activity',
  'animal',
] as const;

const TIME_GRANULARITIES = ['exact', 'period', 'none'] as const;

// ---------------------------------------------------------------------------
// What Gemini is asked for
// ---------------------------------------------------------------------------

const EVENT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    action: { type: Type.STRING },
    category: { type: Type.STRING, enum: [...CATEGORIES] },
    entity_name: { type: Type.STRING },
    entity_type: { type: Type.STRING, enum: [...ENTITY_TYPES, UNSPECIFIED] },
    amount: { type: Type.NUMBER },
    amount_direction: { type: Type.STRING, enum: ['spent', 'received', UNSPECIFIED] },
    expense_category: { type: Type.STRING, enum: [...EXPENSE_CATEGORIES, UNSPECIFIED] },
    event_date: { type: Type.STRING },
    time_value: { type: Type.STRING },
    time_granularity: { type: Type.STRING, enum: [...TIME_GRANULARITIES] },
    period: { type: Type.STRING, enum: ['morning', 'afternoon', 'evening', 'night', UNSPECIFIED] },
    source_text: { type: Type.STRING },
    confidence: { type: Type.NUMBER },
  },
  required: [
    'action',
    'category',
    'entity_name',
    'entity_type',
    'amount',
    'amount_direction',
    'expense_category',
    'event_date',
    'time_value',
    'time_granularity',
    'period',
    'source_text',
    'confidence',
  ],
};

export const RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    titles: { type: Type.ARRAY, items: { type: Type.STRING } },
    summary: { type: Type.STRING },
    cleaned_text: { type: Type.STRING },
    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
    // What was built, from a "Task:" line. Empty on most days, and that is
    // the normal case rather than a failure.
    tasks: { type: Type.ARRAY, items: { type: Type.STRING } },
    events: { type: Type.ARRAY, items: EVENT_SCHEMA },
  },
  required: ['titles', 'summary', 'cleaned_text', 'tags', 'tasks', 'events'],
};

// ---------------------------------------------------------------------------
// What is accepted back
// ---------------------------------------------------------------------------

const ModelEvent = z.object({
  action: z.string(),
  // A category outside the closed set becomes 'other' rather than failing the
  // whole entry: one odd label is not worth losing a summary over, and 'other'
  // is what the enum's fallback exists for.
  category: z.string(),
  entity_name: z.string(),
  entity_type: z.string(),
  amount: z.number(),
  amount_direction: z.string(),
  expense_category: z.string(),
  event_date: z.string(),
  time_value: z.string(),
  time_granularity: z.string(),
  period: z.string(),
  source_text: z.string(),
  confidence: z.number(),
});

export const ModelResponse = z.object({
  titles: z.array(z.string()),
  summary: z.string(),
  cleaned_text: z.string(),
  tags: z.array(z.string()),
  tasks: z.array(z.string()),
  events: z.array(ModelEvent),
});

export type ModelResponse = z.infer<typeof ModelResponse>;
export type ModelEvent = z.infer<typeof ModelEvent>;
