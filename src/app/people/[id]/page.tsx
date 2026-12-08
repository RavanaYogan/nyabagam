import { mdiCommentQuestionOutline } from '@mdi/js';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Icon } from '@/components/icon';
import { PersonPicture } from '@/components/person-picture';
import { entriesForPerson, getPerson } from '@/db/repositories/insights';
import { formatDayMonth, formatShortDate } from '@/lib/date';
import { hasPersonPicture } from '@/server/people-pictures';

import styles from './person.module.css';

export const dynamic = 'force-dynamic';

/**
 * One person, and the days they are in.
 *
 * Clicking a face used to fire a question at the Ask page, which answered
 * something nobody had asked for yet. A name is a thing you open, not a
 * shortcut to one particular question about it - so this is the page, and
 * asking is one of the things you can do from it.
 */
export default async function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const person = await getPerson(Number(id));
  if (!person) notFound();

  const entries = await entriesForPerson(person.id);
  const picture = hasPersonPicture(person.canonical);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Link href="/people" className="caption muted">
          &larr; People
        </Link>
      </header>

      <section className={`card ${styles.profile}`}>
        <PersonPicture canonical={person.canonical} name={person.name} hasPicture={picture} />

        <div className={styles.who}>
          <h1 className={styles.name}>{person.name}</h1>
          <p className="secondary">
            {person.count} {person.count === 1 ? 'mention' : 'mentions'} · first on{' '}
            {formatDayMonth(person.firstSeen)} · last on {formatDayMonth(person.lastSeen)}
          </p>

          <Link
            href={`/ask?q=${encodeURIComponent(`When did I last see ${person.name}?`)}`}
            className={styles.ask}>
            <Icon path={mdiCommentQuestionOutline} size={16} />
            Ask about {person.name}
          </Link>
        </div>
      </section>

      <section aria-labelledby="days">
        <h2 id="days" className={`label muted ${styles.heading}`}>
          Days they are in
        </h2>

        {entries.length === 0 ? (
          <p className="secondary">No entries yet.</p>
        ) : (
          <ul className={styles.list}>
            {entries.map((entry) => (
              <li key={entry.uid}>
                <Link href={`/day/${entry.uid}`} className={`box ${styles.row}`}>
                  <span className={styles.rowHead}>
                    <span className={styles.rowTitle}>{entry.title ?? 'Untitled entry'}</span>
                    <span className="caption muted">{formatShortDate(entry.date)}</span>
                  </span>
                  {entry.summary ? (
                    <span className={`caption secondary ${styles.rowSummary}`}>{entry.summary}</span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
