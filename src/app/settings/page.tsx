import { mdiRobotOutline } from '@mdi/js';
import Link from 'next/link';

import { AvatarPicker } from '@/components/avatar-picker';
import { Icon } from '@/components/icon';
import { ModelHealthButton } from '@/components/model-health';
import { ReindexButton } from '@/components/reindex-button';
import { ThemeSwitch } from '@/components/theme-switch';
import { countUnsummarized, listDeleted, listEntries } from '@/db/repositories/entries';
import { listEscalations } from '@/db/repositories/escalations';
import { reportLoadFailure } from '@/lib/load';
import { hasAvatar } from '@/server/profile';
import { readUsage } from '@/server/usage';

import styles from './settings.module.css';

export const dynamic = 'force-dynamic';

export default async function SettingsPage() {
  let entries = 0;
  let deleted = 0;
  let pending = 0;
  let hard: { question: string; times: number }[] = [];
  let loadError: string | null = null;
  // Read off disk, not out of the index: the picture is a file and has
  // nothing to do with whether the database is readable.
  const picture = hasAvatar();
  // Off disk, like the picture: what the model has cost is a record of this
  // install, not something the index knows.
  const usage = readUsage();

  try {
    const [all, binned, unsummarized, escalations] = await Promise.all([
      listEntries(),
      listDeleted(),
      countUnsummarized(),
      listEscalations(),
    ]);
    entries = all.length;
    deleted = binned.length;
    pending = unsummarized;
    hard = escalations;
  } catch (error) {
    loadError = reportLoadFailure('settings', error);
  }

  return (
    <div className={styles.page}>
      <h1 className="display">Settings</h1>

      {loadError ? <p className={styles.bad} role="alert">{loadError}</p> : null}

      <section className={`box ${styles.section}`}>
        <h2 className="title">You</h2>
        <p className="secondary">
          The picture in the corner of every screen. It is a file in <code>profile/</code> on this
          machine and is never sent anywhere.
        </p>
        <AvatarPicker hasPicture={picture} />
      </section>

      <section className={`box ${styles.section}`}>
        <h2 className="title">Appearance</h2>
        <p className="secondary">
          Light, dark, or whatever this machine is set to. The choice is kept in this browser
          rather than in <code>diary/</code> &mdash; it is about this screen, not about your
          writing.
        </p>
        <ThemeSwitch />
      </section>

      <section className={`box ${styles.section}`}>
        <h2 className="title">Your diary</h2>
        <dl className={styles.facts}>
          <div><dt className="caption muted">Entries</dt><dd className="label">{entries}</dd></div>
          {/* The count is the way in. A number you cannot open is a thing to
              worry about rather than a fact. */}
          <Link href="/trash" className={styles.factLink}>
            <dt className="caption muted">In trash</dt>
            <dd className="label">{deleted}</dd>
            <span className={`caption ${styles.factGo}`}>Open →</span>
          </Link>
          <div><dt className="caption muted">Not summarized</dt><dd className="label">{pending}</dd></div>
        </dl>
      </section>

      <section className={`box ${styles.section}`}>
        <div className={styles.modelHead}>
          <span className={styles.robot} aria-hidden="true">
            <Icon path={mdiRobotOutline} size={22} />
          </span>
          <h2 className="title">The model</h2>
        </div>
        <p className="secondary">
          Summarising is the only thing that leaves this machine, and only when you ask for it.
          Nothing is stored anywhere else.
        </p>
        <p className="caption muted">
          The check runs a real extraction on a one-line entry rather than pinging. A ping answers
          a different question: a model can reply to &ldquo;hello&rdquo; in two seconds while
          rejecting every real request.
        </p>
        {/* What it has cost, counted from what the model itself reported -
            not estimated from the text, which would be a number that looks
            like a measurement and is not one. */}
        <dl className={styles.usage}>
          <div>
            <dt className="caption muted">Tokens in</dt>
            <dd className="label">{usage.promptTokens.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="caption muted">Tokens out</dt>
            <dd className="label">{usage.outputTokens.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="caption muted">Summaries run</dt>
            <dd className="label">{usage.runs.toLocaleString()}</dd>
          </div>
          <div>
            <dt className="caption muted">Last run</dt>
            <dd className="label">
              {usage.lastTotal > 0 ? `${usage.lastTotal.toLocaleString()} tokens` : '—'}
            </dd>
          </div>
        </dl>

        <ModelHealthButton />
      </section>
      <section className={`box ${styles.section}`}>
        <h2 className="title">Where your writing lives</h2>
        <p className="secondary">
          Every entry is a file in <code>diary/</code>, readable in any text editor. The database
          under <code>.data/</code> is an index built from those files.
        </p>
        <p className="caption muted">
          The index is derived and disposable. Rebuilding it cannot lose anything you wrote &mdash;
          it only re-reads the files.
        </p>
        <ReindexButton />
      </section>

      <section className={`box ${styles.section}`}>
        <h2 className="title">Hard questions</h2>
        <p className="secondary">
          Questions the diary could not answer, in your own words. This is the list of what it
          should learn to answer next.
        </p>
        {hard.length === 0 ? (
          <p className="caption muted">Nothing yet.</p>
        ) : (
          <ul className={styles.hard}>
            {hard.map((row) => (
              <li key={row.question}>
                <span>{row.question}</span>
                <span className="caption muted">
                  {row.times}&times;
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
