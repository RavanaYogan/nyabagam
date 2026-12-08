import 'server-only';

import { listVocabulary } from '@/db/repositories/entities';
import { logEscalation } from '@/db/repositories/escalations';
import { listTagNames } from '@/db/repositories/tags';
import { toLocalDate } from '@/lib/date';
import { answerFromFts } from '@/server/search/fts';
import { parseQuestion, type EntityCandidate, type StructuredQuery } from '@/server/search/parser';
import { answerFromSql } from '@/server/search/sql';
import type { AskResult } from '@/types/answer';

/**
 * The tiers, in order. A question only climbs when the tier below it declines.
 *
 *   1. parse -> SQL -> format string      offline, cannot fabricate a number
 *   2. FTS5 keyword match -> snippets     offline
 *   3. semantic search -> synthesis       not built yet
 *   4. model reads the question -> SQL    not built yet
 *
 * Tier 1 is the product and the rest are the fallback, not the other way
 * round. "How much did I spend today" is a sum over rows the database already
 * holds; sending that to a model would be slower, cost a request, and produce
 * a number nothing could check.
 */

async function vocabulary() {
  const [entities, tags] = await Promise.all([listVocabulary(), listTagNames()]);
  return { entities, tags };
}

export async function ask(question: string): Promise<AskResult> {
  const trimmed = question.trim();
  if (trimmed.length === 0) return { kind: 'unanswered', reason: 'Ask something first.' };

  const vocab = await vocabulary();
  const parsed = parseQuestion(trimmed, vocab, toLocalDate());

  // More than one thing goes by that name. One tap decides it - never a guess,
  // and never a model.
  if (parsed.kind === 'ambiguous') {
    return {
      kind: 'ambiguous',
      question: trimmed,
      surface: parsed.surface,
      candidates: parsed.candidates,
    };
  }

  if (parsed.kind === 'resolved') {
    const answer = await answerFromSql(parsed.query);
    if (answer) return { kind: 'answer', answer };
    // Tier 1 understood the question and had nothing to answer it with - a
    // time nobody wrote down, say. That is an escalation, not an answer.
    return escalate(trimmed, `tier 1 has no ${parsed.query.intent} to give`);
  }

  return escalate(trimmed, parsed.reason);
}

/** Everything above tier 1, once it has declined and said why. */
async function escalate(question: string, reason: string): Promise<AskResult> {
  const keyword = await answerFromFts(question);
  if (keyword) {
    await logEscalation(question, 2, reason);
    return { kind: 'answer', answer: keyword };
  }

  // Tiers 3 and 4 would go here. Until they exist, this says so plainly rather
  // than implying the diary holds nothing on the subject.
  await logEscalation(question, 0, reason);
  return {
    kind: 'unanswered',
    reason:
      'I could not work that one out from the structure, and none of your entries use those exact words. ' +
      'Try naming a person, a thing, a category or a period - "how much on fuel this month", "when did I last see Amma".',
  };
}

/**
 * The answer to a clarification tap. The question is re-run with the decision
 * already made rather than parsed again and found ambiguous a second time.
 */
export async function askWithEntity(
  question: string,
  entity: EntityCandidate,
): Promise<AskResult> {
  const vocab = await vocabulary();
  // Only the chosen entity is in scope, so the same words now have one
  // reading. Everything else about the question parses exactly as before.
  const narrowed = {
    entities: vocab.entities.filter((candidate) => candidate.id === entity.id),
    tags: vocab.tags,
  };
  const parsed = parseQuestion(question, narrowed, toLocalDate());

  if (parsed.kind === 'resolved') {
    const query: StructuredQuery = { ...parsed.query, entity };
    const answer = await answerFromSql(query);
    if (answer) return { kind: 'answer', answer };
  }

  return escalate(question, parsed.kind === 'unresolved' ? parsed.reason : 'still ambiguous');
}
