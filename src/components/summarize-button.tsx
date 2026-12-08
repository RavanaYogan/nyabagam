'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { summarize } from '@/app/actions';
import type { ProcessingStatus } from '@/types/entry';

import styles from './summarize-button.module.css';

/**
 * The only thing in this app that sends an entry anywhere, and it happens
 * because someone pressed it. Never on a timer, never on save, never on open -
 * so the model is reached deliberately or not at all.
 */

const LABEL: Record<ProcessingStatus, string> = {
  idle: 'Summarize',
  queued: 'Summarize',
  summarizing: 'Summarizing…',
  ready: 'Summarize again',
  failed: 'Try again',
};

export function SummarizeButton({ uid, status }: { uid: string; status: ProcessingStatus }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        disabled={pending}
        onClick={() => {
          setError(null);
          setNote(null);
          startTransition(async () => {
            const outcome = await summarize(uid);
            if (outcome.ok) {
              setNote(
                [
                  `Found ${outcome.events} ${outcome.events === 1 ? 'thing' : 'things'} that happened`,
                  // Only mentioned when there were any. Most days have no
                  // Task: line, and "0 tasks" reads as something failing.
                  outcome.tasks > 0
                    ? `${outcome.tasks} ${outcome.tasks === 1 ? 'task' : 'tasks'} built`
                    : null,
                  outcome.tags > 0 ? `${outcome.tags} tags` : null,
                ]
                  .filter(Boolean)
                  .join(' · ') + '.',
              );
              router.refresh();
            } else {
              // Said in full. A summary that failed silently is an entry that
              // quietly stops appearing in insights and in search.
              setError(outcome.reason);
            }
          });
        }}>
        {pending ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Summarizing…
          </>
        ) : (
          LABEL[status]
        )}
      </button>

      <p className={`caption ${styles.note}`} role="status" aria-live="polite">
        {error ? <span className={styles.bad}>{error}</span> : note}
      </p>
    </div>
  );
}
