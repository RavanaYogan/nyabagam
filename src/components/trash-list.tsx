'use client';

import { mdiDeleteForeverOutline, mdiEyeOutline, mdiRestore } from '@mdi/js';
import { useState, useTransition } from 'react';

import { purgeEntry, untrashEntry } from '@/app/actions';
import { Icon } from '@/components/icon';
import { entryHeadline, formatShortDate } from '@/lib/date';
import type { Entry } from '@/types/entry';

import styles from './trash-list.module.css';

/**
 * What is in the trash, and the three things you can do about it.
 *
 * Preview opens the writing here rather than navigating to it. Deciding
 * whether to restore something means reading a line or two of it, and a
 * decision that costs a page load and a press of Back is a decision people
 * stop making - they leave the trash full instead.
 *
 * Restoring is one press. Deleting for good asks first and says what it means,
 * because it is the one action in this app that actually destroys writing.
 */
export function TrashList({ entries }: { entries: Entry[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  if (entries.length === 0) {
    return <p className="caption muted">The trash is empty.</p>;
  }

  return (
    <ul className={styles.list}>
      {entries.map((entry) => {
        const headline = entryHeadline(entry.rawText, entry.title);
        const showing = open === entry.uid;

        return (
          <li key={entry.uid} className={`box ${styles.row}`}>
            <div className={styles.head}>
              <span className={styles.what}>
                <span className={styles.headline}>{headline}</span>
                <span className="caption muted">{formatShortDate(entry.entryDate)}</span>
              </span>

              {asking === entry.uid ? (
                <span className={styles.confirm}>
                  <span className="caption muted">Delete the file too?</span>
                  <button
                    type="button"
                    className={styles.forever}
                    disabled={busy}
                    onClick={() =>
                      startTransition(async () => {
                        await purgeEntry(entry.uid);
                        setAsking(null);
                      })
                    }>
                    {busy ? 'Deleting…' : 'Yes, for good'}
                  </button>
                  <button type="button" className={styles.no} onClick={() => setAsking(null)}>
                    Keep
                  </button>
                </span>
              ) : (
                <span className={styles.actions}>
                  <button
                    type="button"
                    className={`${styles.action} ${showing ? styles.on : ''}`}
                    onClick={() => setOpen(showing ? null : entry.uid)}
                    aria-expanded={showing}
                    title={showing ? 'Hide it' : 'Preview'}>
                    <Icon path={mdiEyeOutline} size={16} />
                    <span className={styles.label}>{showing ? 'Hide' : 'Preview'}</span>
                  </button>

                  <button
                    type="button"
                    className={styles.action}
                    disabled={busy}
                    onClick={() => startTransition(async () => void (await untrashEntry(entry.uid)))}
                    title="Put it back">
                    <Icon path={mdiRestore} size={16} />
                    <span className={styles.label}>Restore</span>
                  </button>

                  <button
                    type="button"
                    className={`${styles.action} ${styles.danger}`}
                    onClick={() => setAsking(entry.uid)}
                    title="Delete for good">
                    <Icon path={mdiDeleteForeverOutline} size={16} />
                  </button>
                </span>
              )}
            </div>

            {showing ? (
              <div className={styles.preview}>
                {/* The whole entry, as written. A trimmed preview of the thing
                    you are deciding whether to keep would be deciding for
                    you. */}
                <p className={styles.raw}>{entry.rawText}</p>
                {entry.summary ? (
                  <p className={`caption muted ${styles.summary}`}>{entry.summary}</p>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
