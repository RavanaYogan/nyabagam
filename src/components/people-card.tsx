import Link from 'next/link';

import { PersonTile } from '@/components/person-tile';
import type { PersonCount } from '@/db/repositories/insights';
import { picturedFirst } from '@/lib/people';

import styles from './people-card.module.css';

/**
 * Who is in your diary.
 *
 * Every name here was written by you - pulled out of a summary, or typed with
 * an `@` while writing - so this is not a contact list. It is the cast of what
 * you have actually recorded, counted by SQL, so no name can be here that the
 * entries do not support.
 *
 * A face opens that person. The camera on it changes their picture without
 * going anywhere, because giving someone a face is a small thing done in
 * passing - usually while looking at a list and noticing a name without one.
 */
export function PeopleCard({
  people,
  total,
  canonicals,
  pictured,
}: {
  people: PersonCount[];
  total: number;
  /** Each person's portable key, for finding and filing their picture. */
  canonicals: ReadonlyMap<number, string>;
  /** The keys that already have a picture on disk. */
  pictured: ReadonlySet<string>;
}) {
  return (
    <section className={`card ${styles.card}`} aria-labelledby="people-heading">
      {/* The card is the link. The faces sit above it so a person still opens
          their own page rather than the list. */}
      <Link href="/people" className={styles.cardLink} aria-label="Everyone in your diary" />

      <div className={styles.head}>
        <h2 id="people-heading" className={styles.heading}>
          People
        </h2>
        {total > people.length ? <span className="caption muted">{total} named</span> : null}
      </div>

      <p className={`caption muted ${styles.sub}`}>The names that come up in your entries</p>

      {people.length === 0 ? (
        <p className={`caption muted ${styles.empty}`}>
          No one yet. Names appear here once you write <code>@</code> and a name, or summarize an
          entry that mentions someone.
        </p>
      ) : (
        /* Laid out like a phonebook: a face, a name under it, in a grid you
           read by scanning rather than line by line. */
        <ul className={styles.grid}>
          {/* Whoever has a picture first. A grid of identical drawn figures is
              read one label at a time; real faces at the front are read by
              looking, which is what faces are for. */}
          {picturedFirst(people, (person) =>
            pictured.has(canonicals.get(person.id) ?? person.name.toLowerCase()),
          ).map((person) => {
            const canonical = canonicals.get(person.id) ?? person.name.toLowerCase();

            return (
              <li key={person.id}>
                {/* A face and a name, and nothing else. The count belongs on
                    the People page, where there is room to read it; here it
                    was a number under every face with no column heading to
                    say what it counted. */}
                <PersonTile
                  id={person.id}
                  name={person.name}
                  canonical={canonical}
                  initials={initials(person.name)}
                  hasPicture={pictured.has(canonical)}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Two letters at most, from the first and last word of the name as written. */
function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const first = words[0]?.charAt(0) ?? '';
  const last = words.length > 1 ? (words[words.length - 1]?.charAt(0) ?? '') : '';
  return `${first}${last}`.toUpperCase();
}
