import type { LocalDate } from '@/lib/date';

/**
 * An answer and the entries it was built from.
 *
 * `sources` is not decoration and is never optional. An answer with no
 * provenance is the one thing this project does not ship: without it there is
 * no way to tell a fact read out of the diary from a sentence a model found
 * agreeable.
 */
export type AnswerSource = {
  /** The portable id, so the chip can link to the entry on any machine. */
  entryUid: string;
  entryDate: LocalDate;
  title: string | null;
  snippet: string | null;
};

export type Answer = {
  text: string;
  sources: AnswerSource[];
  /** Which tier produced it. Different tiers are different kinds of confidence. */
  tier: 1 | 2 | 3 | 4;
};

export type AskResult =
  | { kind: 'answer'; answer: Answer }
  /** Tier 1 found more than one reading. One tap decides it, never a model. */
  | { kind: 'ambiguous'; question: string; surface: string; candidates: { id: number; name: string }[] }
  | { kind: 'unanswered'; reason: string };
