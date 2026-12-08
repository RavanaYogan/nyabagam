import { mdiAccount } from '@mdi/js';
import Link from 'next/link';

import { Icon } from '@/components/icon';

import styles from './person-tile.module.css';

/**
 * One person, as a face and a name.
 *
 * No controls on the tile. A camera button sat here for a while and it was
 * wrong twice over: it put an edit affordance on every face in a grid meant
 * for scanning, and it meant a small square held two targets that did
 * different things. Opening the person is the one thing a face does; their
 * page is where the picture is changed.
 */
export function PersonTile({
  id,
  name,
  canonical,
  initials,
  hasPicture,
  children,
}: {
  id: number;
  name: string;
  /** The portable key their picture is filed under. */
  canonical: string;
  initials: string;
  hasPicture: boolean;
  /** Whatever the caller puts under the name - a count, a date, nothing. */
  children?: React.ReactNode;
}) {
  return (
    <Link href={`/people/${id}`} className={`box ${styles.tile}`}>
      <span className={styles.badge}>
        {hasPicture ? (
          // Plain <img>: the route 404s until a picture is chosen, and
          // next/image has no way to fall back when it does.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`/api/people/${encodeURIComponent(canonical)}/avatar`}
            alt=""
            className={styles.face}
          />
        ) : (
          <Icon path={mdiAccount} size={26} />
        )}

        {/* The initial is what tells two drawn figures apart. It stays on a
            photograph too, so the tiles do not change shape depending on who
            happens to have one. */}
        <span className={styles.initial} aria-hidden="true">
          {initials}
        </span>
      </span>

      <span className={styles.name}>{name}</span>
      {children}
    </Link>
  );
}
