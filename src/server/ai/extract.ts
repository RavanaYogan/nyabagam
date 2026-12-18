import 'server-only';

import { GoogleGenAI } from '@google/genai';

import { normalize, type Extraction } from '@/server/ai/normalize';
import { PROMPT_VERSION, SYSTEM_PROMPT, userPrompt } from '@/server/ai/prompt';
import { recordUsage } from '@/server/usage';
import { ModelResponse, RESPONSE_SCHEMA } from '@/server/ai/schema';

/**
 * The one place a model is called for extraction, and the only code in this
 * project that sends an entry anywhere.
 *
 * It runs on the server. The key is read here, from the environment, and is
 * never serialised into anything the browser receives.
 */

export class ExtractionError extends Error {
  /** Whether trying again later could plausibly work. */
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'ExtractionError';
    this.retryable = retryable;
  }
}

// Chosen on measurement, not on tier. See docs/lessons.md, 13.
const DEFAULT_MODEL = 'gemini-flash-lite-latest';

export function client(): { ai: GoogleGenAI; model: string } {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ExtractionError(
      'No GEMINI_API_KEY. Put one in .env.local and restart, or keep writing - everything except summarising works without it.',
      false,
    );
  }
  return {
    ai: new GoogleGenAI({ apiKey }),
    model: process.env.EXTRACTION_MODEL?.trim() || DEFAULT_MODEL,
  };
}

/**
 * Whether this is worth another attempt.
 *
 * Worth being exact about: a 503 from an overloaded model and a 400 from a
 * malformed request look equally like "it failed" and need opposite responses.
 * A whole afternoon once went into "is the quota gone?" when the traceback had
 * said `503 UNAVAILABLE ... high demand` the entire time.
 */
export function isRetryable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  if (/\b(429|500|502|503|504)\b/.test(message)) return true;
  if (/UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED|overloaded|high demand/i.test(message)) {
    return true;
  }
  // A network failure never reached the model at all.
  if (/fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|network/i.test(message)) return true;
  return false;
}

export type ExtractionResult = Extraction & { model: string; promptVersion: string };

/**
 * How many times to ask when the model says it is busy.
 *
 * This model returns `503 UNAVAILABLE ... high demand` often enough that a
 * single attempt fails for reasons that have nothing to do with the entry -
 * two runs of the same text, seconds apart, one worked and one did not.
 *
 * Bounded and immediate, not a background schedule. Summarising happens
 * because someone pressed a button and is waiting; retrying within that press
 * is what they asked for. Retrying later, unattended, is how a phone quietly
 * spends requests nobody asked it to - which is why the predecessor allowed no
 * retries at all.
 */
const ATTEMPTS = 3;
const BACKOFF_MS = [800, 2500];

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function extractEntry(input: {
  rawText: string;
  entryDate: string;
  knownTags: string[];
}): Promise<ExtractionResult> {
  const { ai, model } = client();

  let raw = '';
  let lastError: ExtractionError | null = null;

  for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt(input.rawText, input.entryDate, input.knownTags),
        config: {
          systemInstruction: SYSTEM_PROMPT,
          responseMimeType: 'application/json',
          responseSchema: RESPONSE_SCHEMA,
          // Extraction is a reading task, not a writing one. The same entry
          // should produce the same facts twice.
          temperature: 0,
        },
      });
      raw = response.text ?? '';
      // Counted at the point it is known, before anything can throw on the way
      // out. A run that produced unusable JSON still spent the tokens.
      recordUsage(
        response.usageMetadata?.promptTokenCount ?? 0,
        response.usageMetadata?.candidatesTokenCount ?? 0,
      );
      lastError = null;
      break;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const retryable = isRetryable(error);
      lastError = new ExtractionError(message, retryable);

      // A rejected request is rejected however many times it is sent. Only a
      // busy or unreachable model is worth asking again.
      if (!retryable || attempt === ATTEMPTS - 1) break;
      console.warn(`[ai] ${model} attempt ${attempt + 1} failed, retrying: ${message.slice(0, 120)}`);
      await pause(BACKOFF_MS[attempt] ?? 2500);
    }
  }

  if (lastError) throw lastError;

  if (raw.trim().length === 0) {
    // An empty body usually means the response was cut off by a safety filter
    // or a token limit, and both are worth one more try later.
    throw new ExtractionError('The model returned nothing.', true);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ExtractionError('The model returned something that was not JSON.', true);
  }

  // The schema constrains generation; this checks what actually arrived. Those
  // are not the same thing, and this data goes straight into the database.
  const checked = ModelResponse.safeParse(parsed);
  if (!checked.success) {
    const first = checked.error.issues[0];
    throw new ExtractionError(
      `The model's answer did not fit the expected shape: ${first.path.join('.')} ${first.message}`,
      true,
    );
  }

  return {
    ...normalize(checked.data, input.entryDate),
    model,
    promptVersion: PROMPT_VERSION,
  };
}

/** Whether summarising is available at all, for the UI to say so up front. */
export function hasApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}
