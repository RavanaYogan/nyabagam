'use client';

import { mdiSync } from '@mdi/js';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { syncEverything, type FullSyncOutcome } from '@/app/actions';
import { Icon } from '@/components/icon';

import styles from './sync-button.module.css';

/**
 * Makes the whole app agree with what is on disk.
 *
 * Reads `diary/` back into the index, summarises everything that never was,
 * and collects the wake-up times the entries themselves named. Those three
 * are one button because they are one sequence: an entry that is not indexed
 * cannot be summarised, and an entry that is not summarised has no events for
 * a time to be read out of.
 *
 * It is never disabled. "Nothing to summarise" was not the same as "nothing to
 * sync" - a file edited by hand, or a summary that produced an hour the card
 * has not seen, is exactly when this gets pressed.
 */
export function SyncButton({ pending: count }: { pending: number }) {
  const router = useRouter();
  const [running, startTransition] = useTransition();
  const [outcome, setOutcome] = useState<FullSyncOutcome | null>(null);

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        disabled={running}
        onClick={() => {
          setOutcome(null);
          startTransition(async () => {
            setOutcome(await syncEverything());
            router.refresh();
          });
        }}>
        {running ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Syncing…
          </>
        ) : (
          <>
            <Icon path={mdiSync} size={18} />
            {count > 0 ? `Sync everything · ${count} to summarize` : 'Sync everything'}
          </>
        )}
      </button>

      <p className={`caption ${styles.note}`} role="status" aria-live="polite">
        {outcome ? describe(outcome) : 'Index, summaries and wake-up times'}
      </p>
    </div>
  );
}

/**
 * What actually happened, in the order it happened.
 *
 * Every step reports even when it did nothing, because "0 summarized" and "the
 * summarising did not run" are different facts and silence looks like both.
 * The reason comes with the count: a bare "2 failed" is the message that sends
 * someone guessing.
 */
function describe(outcome: FullSyncOutcome): string {
  const parts = [
    `${outcome.indexed} ${outcome.indexed === 1 ? 'entry' : 'entries'} read`,
    outcome.pruned > 0 ? `${outcome.pruned} gone` : null,
    outcome.unreadable > 0 ? `${outcome.unreadable} unreadable` : null,
    outcome.attempted === 0
      ? 'all summarized'
      : `${outcome.summarized} of ${outcome.attempted} summarized`,
    outcome.failed > 0 ? `${outcome.failed} failed` : null,
    outcome.wakeups > 0
      ? `${outcome.wakeups} wake-up ${outcome.wakeups === 1 ? 'time' : 'times'}`
      : null,
    outcome.firstError,
  ];
  return parts.filter(Boolean).join(' · ');
}
