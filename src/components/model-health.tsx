'use client';

import { useState, useTransition } from 'react';

import { checkAi } from '@/app/actions';
import type { ModelHealth } from '@/server/ai/health';

import styles from './model-health.module.css';

/**
 * Whether the model can actually do the job right now.
 *
 * It runs a real extraction on a one-line entry rather than pinging, because a
 * ping answers a different question than the one being asked. It costs a
 * request, so it happens on a press and never on page load.
 */
export function ModelHealthButton() {
  const [result, setResult] = useState<ModelHealth | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.button}
        disabled={pending}
        onClick={() => {
          setResult(null);
          startTransition(async () => setResult(await checkAi()));
        }}>
        {pending ? (
          <>
            <span className={styles.spinner} aria-hidden="true" />
            Checking…
          </>
        ) : (
          'Check the model'
        )}
      </button>

      <div className={styles.result} role="status" aria-live="polite">
        {result === null ? null : result.ok ? (
          <>
            {/* The word first, then the detail. A green tick alone would be
                the only signal, and colour never carries meaning by itself. */}
            <p className={`caption ${result.notes.length === 0 ? styles.good : styles.warn}`}>
              {result.notes.length === 0 ? 'Working' : 'Answering, but not correctly'}
            </p>
            <dl className={styles.facts}>
              <div>
                <dt className="caption muted">Model</dt>
                <dd className="caption">{result.model}</dd>
              </div>
              <div>
                <dt className="caption muted">Round trip</dt>
                <dd className="caption">{(result.ms / 1000).toFixed(1)}s</dd>
              </div>
              <div>
                <dt className="caption muted">Prompt</dt>
                <dd className="caption">{result.promptVersion}</dd>
              </div>
              <div>
                <dt className="caption muted">Facts found</dt>
                <dd className="caption">{result.events}</dd>
              </div>
            </dl>

            {/* Reaching the model is not the same as it being right. These are
                the rules the probe entry exists to test. */}
            {result.notes.length > 0 ? (
              <ul className={styles.notes}>
                {result.notes.map((note) => (
                  <li key={note} className="caption">
                    It {note}.
                  </li>
                ))}
              </ul>
            ) : (
              <p className="caption muted">
                Read the amount, its direction, and left &ldquo;in the evening&rdquo; as an evening
                rather than inventing a clock time.
              </p>
            )}
          </>
        ) : (
          <>
            <p className={`caption ${styles.bad}`}>Not working</p>
            <p className="caption secondary">{result.reason}</p>
            <p className="caption muted">
              {result.retryable
                ? 'That usually means the model is busy rather than anything being wrong here. Worth pressing again in a minute.'
                : 'That one will not fix itself by retrying - the request was rejected rather than dropped.'}
              {result.ms > 0 ? ` Gave up after ${(result.ms / 1000).toFixed(1)}s.` : ''}
            </p>
          </>
        )}
      </div>
    </div>
  );
}
