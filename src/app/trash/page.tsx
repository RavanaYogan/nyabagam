import Link from 'next/link';

import { TrashList } from '@/components/trash-list';
import { listDeleted } from '@/db/repositories/entries';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

import styles from './trash.module.css';

export const dynamic = 'force-dynamic';

/**
 * What you deleted, and what you can still do about it.
 *
 * Its own page rather than a section on two others: the trash is a place you
 * go when you are looking for something, and a list buried under settings is
 * a list you have to remember exists. The counts on Settings and Storage now
 * open this.
 *
 * Nothing here is gone. A deleted entry's file is rewritten with
 * `status: deleted` rather than removed, which is exactly why it can be read
 * back and put back.
 */
export default async function TrashPage() {
  let entries: Entry[] = [];
  let loadError: string | null = null;

  try {
    entries = await listDeleted();
  } catch (error) {
    loadError = reportLoadFailure('trash', error);
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="display">Trash</h1>
          <p className="caption muted">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'} deleted, still on disk
          </p>
        </div>

        <Link href="/settings" className={`label ${styles.back}`}>
          ← Settings
        </Link>
      </header>

      {loadError ? (
        <p className={styles.bad} role="alert">
          {loadError}
        </p>
      ) : (
        <TrashList entries={entries} />
      )}
    </div>
  );
}
