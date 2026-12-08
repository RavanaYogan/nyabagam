import 'server-only';

import { getDatabase } from '@/db/database';

/**
 * Every question a tier could not answer, in the asker's own words.
 *
 * This is the roadmap for growing tier 1. A normalised version would lose
 * exactly the phrasing that makes the log useful, so the question is stored
 * raw - and it never leaves this machine, so there is no reason not to.
 */
export async function logEscalation(
  question: string,
  answeredBy: number,
  reason: string,
): Promise<void> {
  const db = await getDatabase();
  await db.run(
    'INSERT INTO escalations (question, answered_by, reason, created_at) VALUES (?, ?, ?, ?)',
    question,
    answeredBy,
    reason,
    new Date().toISOString(),
  );
}

export type EscalationGroup = { question: string; times: number; lastAsked: string };

/** Grouped by question, most asked first: the ones worth teaching tier 1 next. */
export async function listEscalations(): Promise<EscalationGroup[]> {
  const db = await getDatabase();
  return db.all<EscalationGroup>(
    `SELECT question, COUNT(*) AS times, MAX(created_at) AS lastAsked
       FROM escalations
      WHERE answered_by = 0
      GROUP BY LOWER(question)
      ORDER BY times DESC, lastAsked DESC
      LIMIT 50`,
  );
}
