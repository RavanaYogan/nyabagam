import 'server-only';

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inHome } from '@/server/home';

/**
 * What the model has cost.
 *
 * Summarising is the only thing in this app that leaves the machine, and it is
 * the only thing that is metered. A running total is the difference between
 * knowing that and guessing at it - and guessing is what makes people stop
 * pressing a button they were told is free.
 *
 * A file in `profile/`, like the to-do list: it is a record of what this
 * install has done, not something derived from `diary/`, so a rebuilt index
 * must not wipe it.
 */

const PROFILE_DIR = inHome('profile');
const USAGE_PATH = path.join(PROFILE_DIR, 'usage.json');

export type Usage = {
  /** Tokens the entries and the prompt cost to send. */
  promptTokens: number;
  /** Tokens the model wrote back. */
  outputTokens: number;
  /** Summaries that reached the model, successful or not. */
  runs: number;
  /** ISO timestamp of the last one, or null before the first. */
  lastAt: string | null;
  /** Total of the last run alone, so "what did that press cost" has an answer. */
  lastTotal: number;
};

const EMPTY: Usage = {
  promptTokens: 0,
  outputTokens: 0,
  runs: 0,
  lastAt: null,
  lastTotal: 0,
};

export function readUsage(): Usage {
  if (!existsSync(USAGE_PATH)) return EMPTY;

  try {
    const parsed: unknown = JSON.parse(readFileSync(USAGE_PATH, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return EMPTY;
    const row = parsed as Record<string, unknown>;

    return {
      promptTokens: count(row.promptTokens),
      outputTokens: count(row.outputTokens),
      runs: count(row.runs),
      lastAt: typeof row.lastAt === 'string' ? row.lastAt : null,
      lastTotal: count(row.lastTotal),
    };
  } catch {
    // A file that will not parse is not a reason to stop summarising. The
    // counter is a convenience; losing it costs nothing that was written.
    return EMPTY;
  }
}

function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

/**
 * Adds one run to the total.
 *
 * Never throws. This is bookkeeping attached to the end of a model call, and a
 * counter that could fail the summary it was counting would be worse than no
 * counter at all.
 */
export function recordUsage(promptTokens: number, outputTokens: number): void {
  try {
    const current = readUsage();
    const next: Usage = {
      promptTokens: current.promptTokens + count(promptTokens),
      outputTokens: current.outputTokens + count(outputTokens),
      runs: current.runs + 1,
      lastAt: new Date().toISOString(),
      lastTotal: count(promptTokens) + count(outputTokens),
    };

    mkdirSync(PROFILE_DIR, { recursive: true });
    const temporary = `${USAGE_PATH}.tmp`;
    writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, 'utf8');
    renameSync(temporary, USAGE_PATH);
  } catch {
    // Deliberately silent. See above.
  }
}
