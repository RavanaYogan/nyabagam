'use client';

import { useState, useTransition } from 'react';

import { reindex } from '@/app/actions';
import type { IndexOutcome } from '@/server/index-diary';

import styles from './reindex-button.module.css';

/**
 * Re-reads `diary/` and rebuilds the index from it.
 *
 * Safe at any moment, which is the whole point: when something looks wrong,
 * the remedy in this app is always to rebuild derived data, never to delete
 * written data. Files edited by hand or arriving through git show up here.
 */
export function ReindexButton() {
  const [outcome, setOutcome] = useState<IndexOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        disabled={pending}
        onClick={() => {
          setOutcome(null);
          setError(null);
          startTransition(async () => {
            try {
              setOutcome(await reindex());
            } catch (cause) {
              setError(cause instanceof Error ? cause.message : String(cause));
            }
          });
        }}>
        {pending ? 'Rebuilding…' : 'Rebuild index from diary/'}
      </button>

      <div className={styles.note} role="status" aria-live="polite">
        {error ? <p className={`caption ${styles.bad}`}>{error}</p> : null}

        {outcome ? (
          <p className="caption muted">
            Read {outcome.indexed} {outcome.indexed === 1 ? 'entry' : 'entries'} from disk
            {/* Said out loud. A row dropping out of the index is a page that
                stops existing, and it should never happen silently. */}
            {outcome.pruned > 0
              ? `, and dropped ${outcome.pruned} whose file is gone`
              : ''}
            .
          </p>
        ) : null}

        {/* A file that could not be parsed is named, never skipped quietly -
            otherwise an entry silently stops existing and nothing says so. */}
        {outcome && outcome.failed.length > 0 ? (
          <ul className={styles.failures}>
            {outcome.failed.map((failure) => (
              <li key={failure.file} className="caption">
                <strong>{failure.file}</strong> — {failure.reason}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
