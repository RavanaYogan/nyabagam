import Link from 'next/link';

import { MonthNav } from '@/components/month-nav';
import { CATEGORY_META } from '@/constants/categories';
import { listTasks, type TaskLine } from '@/db/repositories/entry-tasks';
import {
  countByCategory,
  countTotals,
  firstEntryDate,
  moneyFlow,
  topEntities,
  topTags,
  type CategoryCount,
  type EntityCount,
  type MoneyFlow,
  type TagCount,
  type Totals,
} from '@/db/repositories/insights';
import { formatAmount, formatDayMonth } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { clampMonth, earliestMonth, monthTitle, rangeFor, toMonth } from '@/lib/period';

import styles from './insights.module.css';

export const dynamic = 'force-dynamic';

/**
 * One warm ramp, darkest first, read by rank rather than by category.
 *
 * The bars used to take each category's own hue, which put blue, violet,
 * teal and green in one small chart and made it look like a legend for
 * something rather than a picture of a month. The labels are right there on
 * every bar, so nothing here depends on telling the colours apart - and the
 * ramp does say something true, which is the order.
 *
 * Every step keeps at least 3:1 against the white card, so the smallest bar
 * is still a bar and not a smudge.
 */
const RANK_COLOURS = [
  '#9A3412',
  '#C2410C',
  '#EA580C',
  '#F97316',
  '#FB923C',
  '#D97706',
  '#B45309',
  '#92400E',
];

/**
 * Everything a month contained, counted by SQL.
 *
 * No model is involved and none is needed - these are facts about what was
 * written, not interpretations of it, which is why the page can state them
 * plainly rather than hedging. The card on Home is the summary; this is all
 * of it: money, the shape of the month, the people and things that came up,
 * what got built, and the tags.
 */
export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const earliest = earliestMonth(await firstEntryDate());
  const month = clampMonth(toMonth((await searchParams).month), earliest);
  const range = rangeFor(month);
  const name = monthTitle(month);

  let totals: Totals = { entries: 0, days: 0, words: 0, events: 0 };
  let money: MoneyFlow = { spent: 0, received: 0, unclear: 0 };
  let categories: CategoryCount[] = [];
  let entities: EntityCount[] = [];
  let tags: TagCount[] = [];
  let tasks: TaskLine[] = [];
  let loadError: string | null = null;

  try {
    [totals, money, categories, entities, tags, tasks] = await Promise.all([
      countTotals(range),
      moneyFlow(range),
      countByCategory(range),
      topEntities(range, 16),
      topTags(range, 16),
      listTasks(range),
    ]);
  } catch (error) {
    loadError = reportLoadFailure('insights', error);
  }

  const busiest = categories[0]?.count ?? 0;
  const nothing = totals.entries === 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className={styles.title}>Insights</h1>
          <p className="caption muted">Counted from what you wrote. No model involved.</p>
        </div>
        <MonthNav month={month} base="/insights" earliest={earliest} />
      </header>

      {loadError ? (
        <p className={styles.bad} role="alert">
          {loadError}
        </p>
      ) : null}

      {nothing && !loadError ? <p className="secondary">Nothing written in {name}.</p> : null}

      {!nothing && !loadError ? (
        <>
          <section className={`card ${styles.block}`} aria-label={`${name} in numbers`}>
            <div className={styles.tiles}>
              <Tile value={totals.entries} label={totals.entries === 1 ? 'entry' : 'entries'} />
              <Tile value={totals.days} label={totals.days === 1 ? 'day' : 'days'} />
              <Tile value={totals.words} label="words" />
              <Tile value={totals.events} label="things happened" />
              <Tile value={tasks.length} label={tasks.length === 1 ? 'task built' : 'tasks built'} />
            </div>
          </section>

          <section className={`card ${styles.block}`} aria-labelledby="money">
            <h2 id="money" className={styles.heading}>
              Money
            </h2>
            {/* Never one figure. Spent and received are opposites, and adding
                them was wrong by twice the amount. */}
            <div className={styles.money}>
              <Link href={`/spend?month=${month}&direction=spent`} className={styles.moneyCard}>
                <span className="caption muted">Spent</span>
                <span className={styles.moneyFigure}>{formatAmount(money.spent) ?? '₹0'}</span>
                <span className="caption secondary">See what it went on</span>
              </Link>
              <Link href={`/spend?month=${month}&direction=received`} className={styles.moneyCard}>
                <span className="caption muted">Received</span>
                <span className={styles.moneyFigure}>{formatAmount(money.received) ?? '₹0'}</span>
                <span className="caption secondary">See where it came from</span>
              </Link>
            </div>

            {money.unclear > 0 ? (
              <p className={`caption muted ${styles.unclear}`}>
                {formatAmount(money.unclear)} more was written down without saying whether it went
                out or came in. It is counted in neither figure. Open the entry to set it.
              </p>
            ) : null}
          </section>

          <section className={`card ${styles.block}`} aria-labelledby="shape">
            <h2 id="shape" className={styles.heading}>
              What the month was about
            </h2>
            {categories.length > 0 ? (
              <ul className={styles.bars}>
                {categories.map((row, rank) => {
                  const meta = CATEGORY_META[row.category];
                  return (
                    <li key={row.category} className={styles.bar}>
                      {/* The label carries the meaning. The colour carries the
                          rank, which is the thing this chart is actually
                          about - the categories already have their own hues
                          on the calendar, and eight of them side by side here
                          was a chart you had to decode rather than read. */}
                      <span className="caption">{meta.label}</span>
                      <span className={styles.track}>
                        <span
                          className={styles.fill}
                          style={{
                            width: `${Math.max(4, (row.count / busiest) * 100)}%`,
                            background: RANK_COLOURS[Math.min(rank, RANK_COLOURS.length - 1)],
                          }}
                        />
                      </span>
                      <span className="caption muted">{row.count}</span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="caption muted">
                Nothing is summarized this month yet, so there is nothing to count.
              </p>
            )}
          </section>

          <section className={`card ${styles.block}`} aria-labelledby="people">
            <h2 id="people" className={styles.heading}>
              People and things
            </h2>
            <p className="caption muted">
              Every name resolves through its aliases, so &ldquo;my bike&rdquo; and &ldquo;the
              bike&rdquo; are one thing rather than two.
            </p>
            {entities.length > 0 ? (
              <ul className={styles.chips}>
                {entities.map((entity) => (
                  <li key={entity.id} className={styles.chip}>
                    {entity.name} <span className="muted">{entity.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="caption muted">Nobody and nothing has come up yet this month.</p>
            )}
          </section>

          <section className={`card ${styles.block}`} aria-labelledby="built">
            <h2 id="built" className={styles.heading}>
              What you built
            </h2>
            <p className="caption muted">
              From the <code>Task:</code> lines, in your own words and in the order you wrote them.
            </p>
            {tasks.length > 0 ? (
              <ul className={styles.tasks}>
                {tasks.map((task, index) => (
                  <li key={`${task.entryUid}-${index}`}>
                    <Link href={`/day/${task.entryUid}`} className={styles.task}>
                      <span>{task.text}</span>
                      <span className="caption muted">{formatDayMonth(task.date)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="caption muted">
                No <code>Task:</code> lines this month.
              </p>
            )}
          </section>

          <section className={`card ${styles.block}`} aria-labelledby="tags">
            <h2 id="tags" className={styles.heading}>
              Tags
            </h2>
            {tags.length > 0 ? (
              <ul className={styles.chips}>
                {tags.map((tag) => (
                  <li key={tag.name} className={styles.chip}>
                    {tag.name} <span className="muted">{tag.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="caption muted">No tags yet this month.</p>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function Tile({ value, label }: { value: number; label: string }) {
  return (
    <div className={styles.tile}>
      <span className={styles.tileValue}>{value.toLocaleString('en-IN')}</span>
      <span className="caption muted">{label}</span>
    </div>
  );
}
