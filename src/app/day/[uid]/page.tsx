import { mdiPencilOutline } from '@mdi/js';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { EntryTitle } from '@/components/entry-title';
import { Icon } from '@/components/icon';
import { MarkedText } from '@/components/marked-text';
import { SummarizeButton } from '@/components/summarize-button';
import { CATEGORY_META } from '@/constants/categories';
import { getEntryByUid } from '@/db/repositories/entries';
import { listEventsForEntry } from '@/db/repositories/events';
import { listTasksForEntry } from '@/db/repositories/entry-tasks';
import { listPersonNames } from '@/db/repositories/mentions';
import { listTagsForEntry } from '@/db/repositories/tags';
import { formatAmount, formatEventTime, formatShortDate } from '@/lib/date';
import { hasMoney, moneyTotals } from '@/lib/expense';

import styles from './day.module.css';

export const dynamic = 'force-dynamic';

export default async function DayPage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  const entry = await getEntryByUid(uid);
  if (!entry) notFound();

  const [events, tags, tasks, people] = await Promise.all([
    listEventsForEntry(entry.id),
    listTagsForEntry(entry.id),
    listTasksForEntry(entry.id),
    // So a two-word name is drawn whole here too, exactly as it was written.
    listPersonNames(),
  ]);
  const totals = moneyTotals(events);

  return (
    <article className={styles.page}>
      <header className={styles.header}>
        <Link href="/timeline" className="caption muted">&larr; Timeline</Link>
        <p className="caption muted">{formatShortDate(entry.entryDate)}</p>
        <EntryTitle uid={entry.uid} title={entry.title} suggestions={entry.suggestedTitles} />
        {entry.summary ? <p className="secondary">{entry.summary}</p> : null}
      </header>

      <SummarizeButton uid={entry.uid} status={entry.processingStatus} />

      {entry.processingError ? (
        <p className="caption" role="alert" style={{ color: 'var(--danger)', margin: 0 }}>
          Last attempt: {entry.processingError}
        </p>
      ) : null}

      {tags.length > 0 ? (
        <ul className={styles.tags} aria-label="Tags">
          {tags.map((tag) => <li key={tag} className={styles.tag}>{tag}</li>)}
        </ul>
      ) : null}

      {tasks.length > 0 ? (
        <section aria-labelledby="built">
          <h2 id="built" className="label muted">What you built</h2>
          {/* The writer's own words, in the order written. Not rewritten into
              prose - a technical note tidied into a sentence stops being the
              note. */}
          <ol className={styles.tasks}>
            {tasks.map((task) => (
              <li key={task} className={styles.task}>{task}</li>
            ))}
          </ol>
        </section>
      ) : null}
      {hasMoney(events) ? (
        <section className={styles.money} aria-label="Money">
          {/* Spent and received are never added together. One figure covering
              both was wrong by twice the amount. */}
          <div>
            <span className="caption muted">Spent</span>
            <span className="title">{formatAmount(totals.spent) ?? '—'}</span>
          </div>
          <div>
            <span className="caption muted">Received</span>
            <span className="title">{formatAmount(totals.received) ?? '—'}</span>
          </div>
          {totals.unclearCount > 0 ? (
            <div>
              <span className="caption muted">Direction unclear</span>
              <span className="title">{formatAmount(totals.unclear) ?? '—'}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className={styles.body}>
        <div className={styles.bodyHead}>
          <h2 className="label muted">What you wrote</h2>

          {/* Beside the writing, because this edits the writing. The rename
              button at the top edits the title, and one page with two edit
              buttons has to say which is which by where it sits. */}
          <Link href={`/day/${entry.uid}/edit`} className={styles.edit}>
            <Icon path={mdiPencilOutline} size={15} />
            Edit
          </Link>
        </div>

        {/* The same marks the editor draws: the people you named, and the
            lines you marked as work done. */}
        <p className={styles.raw}>
          <MarkedText text={entry.rawText} people={people} />
        </p>
      </section>

      {events.length > 0 ? (
        <section>
          <h2 className="label muted">What happened</h2>
          <ul className={styles.events}>
            {events.map((event) => {
              const time = formatEventTime(event);
              return (
                <li key={event.id} className={styles.event}>
                  <div className={styles.eventHead}>
                    <span className="label">{event.action}</span>
                    {event.amount !== null ? (
                      <span className="label">
                        {formatAmount(event.amount)}
                        {/* The direction in words: the number alone cannot say
                            which way the money went. */}
                        <span className="caption muted">
                          {' '}{event.amountDirection ?? 'direction unclear'}
                        </span>
                      </span>
                    ) : null}
                  </div>
                  <div className={styles.eventMeta}>
                    {/* Named, not only coloured. */}
                    <span className="caption secondary">{CATEGORY_META[event.category].label}</span>
                    {event.entityName ? <span className="caption muted">· {event.entityName}</span> : null}
                    {time ? <span className="caption muted">· {time}</span> : null}
                  </div>
                  <p className={`caption muted ${styles.source}`}>&ldquo;{event.sourceText}&rdquo;</p>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
