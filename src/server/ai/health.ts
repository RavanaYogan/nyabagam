import 'server-only';

import { extractEntry, hasApiKey } from '@/server/ai/extract';
import { PROMPT_VERSION } from '@/server/ai/prompt';

/**
 * Is the model actually able to do the job.
 *
 * Deliberately not a "hello, are you there" ping. A trivial prompt came back
 * 3/3 in two seconds from a model that was rejecting every real extraction
 * with 503, because the real request carries a thousand-word system
 * instruction and a structured-output schema and was being shed on weight
 * (docs/lessons.md, 13). A check that does not resemble the real call can
 * report green while nothing works.
 *
 * So this runs a genuine extraction, on a deliberately tiny entry, and checks
 * the answer came back in the shape the database expects.
 */

/**
 * Small enough to cost almost nothing, real enough to exercise everything: an
 * amount, a direction that must not be guessed the wrong way, and a time the
 * model must leave as a period rather than inventing a clock for.
 */
const PROBE_TEXT = 'Filled petrol for 100 in the evening.';
const PROBE_DATE = '2026-01-01';

export type ModelHealth =
  | { ok: true; model: string; ms: number; promptVersion: string; events: number; notes: string[] }
  | { ok: false; reason: string; retryable: boolean; ms: number };

export async function checkModel(): Promise<ModelHealth> {
  if (!hasApiKey()) {
    return {
      ok: false,
      retryable: false,
      ms: 0,
      reason:
        'No GEMINI_API_KEY. Put one in .env.local and restart the server. Everything except summarising works without it.',
    };
  }

  const started = Date.now();
  try {
    const result = await extractEntry({
      rawText: PROBE_TEXT,
      entryDate: PROBE_DATE,
      knownTags: [],
    });
    const ms = Date.now() - started;

    // Reached and answered. Now: did it answer correctly? A model that returns
    // valid JSON of the wrong substance is a worse failure than one that
    // errors, because nothing downstream will notice.
    const notes: string[] = [];
    const money = result.events.find((event) => event.amount !== null);

    if (!money) {
      notes.push('did not find the amount in the probe entry');
    } else {
      if (money.amount !== 100) notes.push(`read the amount as ${money.amount}, not 100`);
      if (money.amountDirection !== 'spent') {
        notes.push(`called 100 "${money.amountDirection ?? 'unclear'}" rather than spent`);
      }
      // The rule that matters most: never invent precision. "In the evening"
      // must stay a period and never become a clock time.
      if (money.timeValue !== null) {
        notes.push(`invented a clock time (${money.timeValue}) from "in the evening"`);
      }
    }

    return {
      ok: true,
      model: result.model,
      ms,
      promptVersion: PROMPT_VERSION,
      events: result.events.length,
      notes,
    };
  } catch (error) {
    const ms = Date.now() - started;
    const reason = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      ms,
      // `retryable` is already worked out where the call is made, and the two
      // need opposite responses: a busy model is worth pressing again, a
      // rejected request is not.
      retryable:
        error instanceof Error && 'retryable' in error
          ? Boolean((error as { retryable: unknown }).retryable)
          : false,
      reason,
    };
  }
}
