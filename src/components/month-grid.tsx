import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import Link from 'next/link';

import { CATEGORY_META, type Category } from '@/constants/categories';
import { toLocalDate, type LocalDate } from '@/lib/date';

import styles from './month-grid.module.css';

const WEEK_STARTS_ON = 1;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * A month, with every day that has writing on it filled in.
 *
 * The fill takes the day's dominant category once the day has been summarized,
 * and the accent until then - a day that is written but not yet processed has
 * no category, and giving it one would be a claim the data does not support.
 *
 * Colour never carries that alone. The number stays legible inside the fill,
 * every cell's title says in words what it is, and where categories are drawn
 * the legend underneath names each colour.
 */
export function MonthGrid({
  anchor,
  today,
  entriesByDate,
  categoryByDate,
}: {
  anchor: Date;
  today: LocalDate;
  /** Date to the uid of an entry on it, so a day can link somewhere. */
  entriesByDate: ReadonlyMap<LocalDate, string>;
  categoryByDate: ReadonlyMap<LocalDate, Category>;
}) {
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
    end: endOfWeek(endOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
  });

  return (
    <div className={styles.wrap}>
      <div className={styles.weekdays} aria-hidden="true">
        {WEEKDAYS.map((day, index) => (
          <span key={`${day}-${index}`} className="caption muted">
            {day}
          </span>
        ))}
      </div>

      <div className={styles.grid}>
        {days.map((day) => {
          const date = toLocalDate(day);
          const inMonth = isSameMonth(day, anchor);
          const isToday = date === today;
          const uid = entriesByDate.get(date);
          const category = categoryByDate.get(date);
          const meta = category ? CATEGORY_META[category] : null;
          const future = date > today;

          const label = uid
            ? `${date}${meta ? `, mostly ${meta.label}` : ', written'}`
            : future
              ? `${date}, not yet`
              : `${date}, nothing written`;

          const className = [
            styles.day,
            uid ? styles.written : '',
            isToday ? styles.today : '',
            !inMonth ? styles.outside : '',
            future && !uid ? styles.future : '',
          ]
            .filter(Boolean)
            .join(' ');

          // A dot under the number, in the day's category colour, and the
          // accent where the day is written but not yet summarized. The number
          // itself stays plain: a grid of filled discs is a wall of colour at
          // month size, and the date is the thing you are reading.
          const dot = uid ? (
            <span
              className={styles.dot}
              style={{ background: meta ? meta.light : 'var(--accent)' }}
              aria-hidden="true"
            />
          ) : (
            // Held, not omitted. Without it the numbers on written and empty
            // days sit at different heights.
            <span className={`${styles.dot} ${styles.dotEmpty}`} aria-hidden="true" />
          );

          // Only a day with something on it is a link. A day without is not a
          // dead end to be clicked; it simply is not a link.
          return uid ? (
            <Link key={date} href={`/day/${uid}`} className={className} title={label}>
              <span className={styles.figure}>{day.getDate()}</span>
              {dot}
            </Link>
          ) : (
            <span key={date} className={className} title={label}>
              <span className={styles.figure}>{day.getDate()}</span>
              {dot}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Names every colour the grid actually drew, and nothing it did not. */
export function CategoryLegend({ categories }: { categories: Category[] }) {
  if (categories.length === 0) return null;

  return (
    <ul className={styles.legend} aria-label="What the colours mean">
      {categories.map((category) => {
        const meta = CATEGORY_META[category];
        return (
          <li key={category} className={styles.legendItem}>
            <span className={styles.swatch} style={{ background: meta.light }} />
            <span className="caption secondary">{meta.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
