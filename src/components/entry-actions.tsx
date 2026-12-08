'use client';

import { mdiDeleteOutline, mdiPencilOutline } from '@mdi/js';
import Link from 'next/link';
import { useState, useTransition } from 'react';

import { trashEntry } from '@/app/actions';
import { Icon } from '@/components/icon';

import styles from './entry-actions.module.css';

/**
 * Edit and delete, in the corner of an entry.
 *
 * Delete asks first, in place rather than through a browser dialog, and the
 * question names what happens: this is a soft delete. The row and the file
 * both survive - the file is rewritten with `status: deleted` - so nothing
 * you wrote is destroyed by pressing it, and Settings can still see what is
 * in the trash.
 */
export function EntryActions({ uid, title }: { uid: string; title: string }) {
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();

  if (asking) {
    return (
      <div className={styles.confirm}>
        <span className="caption muted">Move to trash?</span>
        <button
          type="button"
          className={styles.yes}
          disabled={pending}
          onClick={() => startTransition(async () => { await trashEntry(uid); })}>
          {pending ? 'Moving…' : 'Yes'}
        </button>
        <button type="button" className={styles.no} onClick={() => setAsking(false)}>
          No
        </button>
      </div>
    );
  }

  return (
    <div className={styles.actions}>
      <Link
        href={`/day/${uid}/edit`}
        className={styles.action}
        aria-label={`Edit "${title}"`}
        title="Edit">
        <Icon path={mdiPencilOutline} size={16} />
      </Link>

      <button
        type="button"
        className={`${styles.action} ${styles.danger}`}
        onClick={() => setAsking(true)}
        aria-label={`Delete "${title}"`}
        title="Delete">
        <Icon path={mdiDeleteOutline} size={16} />
      </button>
    </div>
  );
}
