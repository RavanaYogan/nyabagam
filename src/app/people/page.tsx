import Link from 'next/link';

import { PersonTile } from '@/components/person-tile';
import {
  countPeople,
  peopleCanonicals,
  topPeople,
  type PersonCount,
} from '@/db/repositories/insights';
import { formatDayMonth } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { picturedFirst } from '@/lib/people';
import { picturedCanonicals } from '@/server/people-pictures';

import styles from './people.module.css';

export const dynamic = 'force-dynamic';

/** Everyone, not the six the card has room for. */
const ALL = 500;

/**
 * Everyone in your diary.
 *
 * The card on the home page is a glance at the top of this list; this is the
 * whole of it, in the same shape, so moving between the two is recognising
 * something rather than learning a second layout.
 *
 * The figures are counted by SQL over events and `@mentions` together, so no
 * name can be here that the writing does not support, and the number beside
 * one is a number the database produced.
 */
export default async function PeoplePage() {
  let people: PersonCount[] = [];
  let total = 0;
  let canonicals = new Map<number, string>();
  let loadError: string | null = null;

  try {
    [people, total] = await Promise.all([topPeople(ALL), countPeople()]);
    // The portable key for each one, so a face can be found on disk without a
    // second query per person.
    canonicals = await peopleCanonicals(people.map((person) => person.id));
  } catch (error) {
    loadError = reportLoadFailure('people', error);
  }

  // Read once for the whole list rather than a stat per tile.
  const pictured = picturedCanonicals(canonicals.values());

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="display">People</h1>
          <p className="caption muted">
            {total} {total === 1 ? 'person' : 'people'} named in your entries
          </p>
        </div>

        <Link href="/" className={`label ${styles.back}`}>
          ← Home
        </Link>
      </header>

      {loadError ? (
        <p className={styles.bad} role="alert">
          {loadError}
        </p>
      ) : people.length === 0 ? (
        <p className="secondary">
          No one yet. Type <code>@</code> while writing to name someone, or summarize an entry that
          mentions a person.
        </p>
      ) : (
        <ul className={styles.grid}>
          {/* Faces first, then the rest, each group in the order the database
              counted them. */}
          {picturedFirst(people, (person) =>
            pictured.has(canonicals.get(person.id) ?? person.name.toLowerCase()),
          ).map((person) => {
            const canonical = canonicals.get(person.id) ?? person.name.toLowerCase();

            return (
              <li key={person.id}>
                <PersonTile
                  id={person.id}
                  name={person.name}
                  canonical={canonical}
                  initials={initials(person.name)}
                  hasPicture={pictured.has(canonical)}>
                  <span className="caption muted">
                    {person.count} {person.count === 1 ? 'mention' : 'mentions'}
                  </span>
                  <span className="caption muted">last {formatDayMonth(person.lastSeen)}</span>
                </PersonTile>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Two letters at most, from the first and last word of the name as written. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.charAt(0) ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
