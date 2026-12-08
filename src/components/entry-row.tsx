import Link from 'next/link';

import { EntryActions } from '@/components/entry-actions';
import { entryHeadline, formatRelativeDate, countWords } from '@/lib/date';
import type { Entry } from '@/types/entry';

import styles from './entry-row.module.css';

/** The words that go with each processing state, so it never shows a bare colour. */
const STATUS_LABEL: Record<string, string> = {
  idle: 'Not summarized',
  queued: 'Queued',
  summarizing: 'Summarizing',
  ready: '',
  failed: 'Failed',
  waiting_connection: 'Waiting for connection',
};

/**
 * One entry, as a way in.
 *
 * The whole box opens the entry, but the link is an overlay rather than a
 * wrapper: the corner holds a rename and a delete, and a button inside an
 * anchor is neither valid nor pressable.
 */
export function EntryRow({
  entry,
  actions = false,
  sittings = 1,
}: {
  entry: Entry;
  actions?: boolean;
  /**
   * How many entries that date has altogether.
   *
   * More than one means this row is standing in for the others, and it says
   * so - a row that quietly represents three is a row that has lost two.
   */
  sittings?: number;
}) {
  const words = countWords(entry.rawText);
  const status = STATUS_LABEL[entry.processingStatus] ?? '';
  const headline = entryHeadline(entry.rawText, entry.title);

  return (
    <li className={styles.item}>
      <div className={styles.row}>
        <Link href={`/day/${entry.uid}`} className={styles.open} aria-label={headline} />

        <div className={styles.head}>
          <span className={styles.headline}>{headline}</span>

          <div className={styles.corner}>
            <span className={`caption muted ${styles.date}`}>
              {formatRelativeDate(entry.entryDate)}
            </span>
            {actions ? <EntryActions uid={entry.uid} title={headline} /> : null}
          </div>
        </div>

        {entry.summary ? (
          <p className={`${styles.summary} secondary`}>{entry.summary}</p>
        ) : (
          <p className={`${styles.summary} muted`}>{entry.rawText.trim().slice(0, 140)}</p>
        )}

        <div className={styles.meta}>
          <span className="caption muted">
            {words} {words === 1 ? 'word' : 'words'}
          </span>
          {/* Named, not coloured. An entry that failed has to say so in words. */}
          {status ? <span className={`caption ${styles.status}`}>{status}</span> : null}
          {sittings > 1 ? (
            <span className={`caption ${styles.status}`}>
              {sittings} entries this day
            </span>
          ) : null}
        </div>
      </div>
    </li>
  );
}
