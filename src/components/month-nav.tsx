import Link from 'next/link';

import { isAtEarliest, isAtLatest, monthTitle, shiftMonth, type Month } from '@/lib/period';

import styles from './month-nav.module.css';

/**
 * Stepping between months. Shared so the calendar, insights and the spending
 * screens cannot disagree about which month they are showing - two copies of
 * "which month is this" drift, and then two screens count different windows
 * and neither says so.
 *
 * Both ends are bounded. There is no future to page into, and below
 * `earliest` there is nothing but empty months - an arrow that leads only to
 * blank screens is worse than no arrow, because it reads as data missing.
 */
export function MonthNav({
  month,
  base,
  earliest,
}: {
  month: Month;
  base: string;
  earliest: Month;
}) {
  const first = isAtEarliest(month, earliest);
  const last = isAtLatest(month);
  const join = base.includes('?') ? '&' : '?';

  return (
    <nav className={styles.nav} aria-label="Month">
      {first ? (
        <span
          className={`${styles.step} ${styles.disabled}`}
          aria-disabled="true"
          aria-label="No earlier month">
          &larr;
        </span>
      ) : (
        <Link
          href={`${base}${join}month=${shiftMonth(month, -1)}`}
          className={styles.step}
          aria-label="Previous month">
          &larr;
        </Link>
      )}

      <span className="label">{monthTitle(month)}</span>

      {last ? (
        <span
          className={`${styles.step} ${styles.disabled}`}
          aria-disabled="true"
          aria-label="No later month">
          &rarr;
        </span>
      ) : (
        <Link
          href={`${base}${join}month=${shiftMonth(month, 1)}`}
          className={styles.step}
          aria-label="Next month">
          &rarr;
        </Link>
      )}
    </nav>
  );
}
