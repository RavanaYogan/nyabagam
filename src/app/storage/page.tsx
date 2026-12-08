import Link from 'next/link';

import { EntryActions } from '@/components/entry-actions';
import { ReindexButton } from '@/components/reindex-button';
import { countUnsummarized, listDeleted, listEntries } from '@/db/repositories/entries';
import { entryHeadline, formatShortDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { duplicateDays, type DuplicateDay } from '@/lib/timeline';
import { diaryStats } from '@/server/diary';

import styles from './storage.module.css';

export const dynamic = 'force-dynamic';

function human(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Where the writing actually is.
 *
 * Read from the files on disk, not from the index. This is the screen you open
 * when you want to be sure the diary is really there, and answering that from
 * the derived copy would be answering a different question.
 */
export default async function StoragePage() {
  const stats = diaryStats();

  let indexed = 0;
  let trashed = 0;
  let pending = 0;
  let duplicates: DuplicateDay[] = [];
  let loadError: string | null = null;

  try {
    const [all, deleted, unsummarized] = await Promise.all([
      listEntries(),
      listDeleted(),
      countUnsummarized(),
    ]);
    indexed = all.length;
    trashed = deleted.length;
    // Days written in more than one sitting. The timeline hides the extras
    // once a day is summarised; this is where they can still be seen.
    duplicates = duplicateDays(all);
    pending = unsummarized;
  } catch (error) {
    loadError = reportLoadFailure('storage', error);
  }

  return (
    <div className={styles.page}>
      <h1 className="display">Storage</h1>

      <section className={`card ${styles.card}`}>
        <h2 className={styles.heading}>On disk</h2>
        <p className="secondary">
          Every entry is a file in <code>diary/</code>, plain text, readable in any editor.
        </p>
        <dl className={styles.facts}>
          <div>
            <dt className="caption muted">Files</dt>
            <dd>{stats.files}</dd>
          </div>
          <div>
            <dt className="caption muted">Size</dt>
            <dd>{human(stats.bytes)}</dd>
          </div>
        </dl>
      </section>

      <section className={`card ${styles.card}`}>
        <h2 className={styles.heading}>The index</h2>
        <p className="secondary">
          A SQLite database under <code>.data/</code>, built from those files. It is derived and
          disposable &mdash; rebuilding it cannot lose anything you wrote.
        </p>
        {loadError ? <p className={styles.bad} role="alert">{loadError}</p> : null}
        <dl className={styles.facts}>
          <div>
            <dt className="caption muted">Indexed</dt>
            <dd>{indexed}</dd>
          </div>
          <div>
            <dt className="caption muted">In trash</dt>
            <dd>
              <Link href="/trash" className={styles.factGo}>
                {trashed} →
              </Link>
            </dd>
          </div>
          <div>
            <dt className="caption muted">Not summarized</dt>
            <dd>{pending}</dd>
          </div>
        </dl>

        {/* The two numbers that should agree. When they do not, something on
            disk did not parse, and that is worth saying rather than leaving
            someone to notice a missing entry later. */}
        {stats.files !== indexed + trashed && !loadError ? (
          <p className={`caption ${styles.warn}`}>
            {stats.files} files on disk but {indexed + trashed} in the index. Rebuild to find out
            which did not parse.
          </p>
        ) : null}

        <ReindexButton />
      </section>

      {duplicates.length > 0 ? (
        <section className={`card ${styles.card}`}>
          <h2 className={styles.heading}>More than one entry on a day</h2>
          <p className="secondary">
            A day written in two sittings is two files, which is right on disk and worth knowing
            about. The timeline shows one row per day once a day has been summarised, so these are
            the days it is standing in for.
          </p>
          <ul className={styles.duplicates}>
            {duplicates.map((day) => (
              <li key={day.date} className={styles.duplicate}>
                <span className="label">{formatShortDate(day.date)}</span>
                <span className="caption muted">
                  {day.entries.length} entries · {day.summarized} summarized
                </span>
                <ul className={styles.dupeEntries}>
                  {day.entries.map((entry) => (
                    <li key={entry.uid} className={styles.dupeRow}>
                      <Link href={`/day/${entry.uid}`} className={`caption ${styles.dupeEntry}`}>
                        {entryHeadline(entry.rawText, entry.title)}
                      </Link>

                      <span className={`caption ${styles.dupeState}`}>
                        {entry.processingStatus === 'ready' ? 'summarized' : 'not summarized'}
                      </span>

                      {/* The timeline shows one row per summarised day, so
                          these are the only place the other sittings can be
                          reached - and an entry you cannot reach is an entry
                          you cannot fix or throw away. */}
                      <EntryActions
                        uid={entry.uid}
                        title={entryHeadline(entry.rawText, entry.title)}
                      />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {stats.unreadable.length > 0 ? (
        <section className={`card ${styles.card}`}>
          <h2 className={styles.heading}>Could not be read</h2>
          <p className="secondary">
            These files are still on disk and nothing has been removed. They are simply not in the
            index until the problem in them is fixed.
          </p>
          <ul className={styles.problems}>
            {stats.unreadable.map((problem) => (
              <li key={problem.file} className="caption">
                <strong>{problem.file}</strong> — {problem.reason}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={`card ${styles.card}`}>
        <h2 className={styles.heading}>Files</h2>
        {stats.entries.length === 0 ? (
          <p className="secondary">Nothing written yet.</p>
        ) : (
          <ul className={styles.files}>
            {stats.entries.map((entry) => (
              <li key={entry.uid} className={styles.file}>
                <span className="caption">{entry.uid}.md</span>
                <span className="caption muted">
                  {formatShortDate(`${entry.uid.slice(0, 4)}-${entry.uid.slice(4, 6)}-${entry.uid.slice(6, 8)}`)}
                  {' · '}
                  {human(entry.bytes)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
