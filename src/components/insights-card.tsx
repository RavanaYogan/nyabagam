import Link from 'next/link';

import { OWNER_FIRST_NAME } from '@/constants/owner';
import type { DayCount } from '@/db/repositories/insights';
import type { LocalDate } from '@/lib/date';
import type { Month } from '@/lib/period';
import { percentChange } from '@/lib/week';

import styles from './insights-card.module.css';

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * The month, summarised, with the week's writing on top.
 *
 * Everything here is counted by SQL, so no figure on this card can be one the
 * database did not produce. It is the front page of the Insights screen rather
 * than a second, differently-calculated version of it - the whole card is the
 * way through to the page that shows all of it.
 *
 * Metrics only: the two weeks, the change between them, and the line. What
 * the month was about, and what the money did, are sections of the Insights
 * page - repeating them here made the card a second, shorter copy of a screen
 * that is one click away, and a card that scrolls is not a glance.
 */
export function InsightsCard({
  thisWeekDates,
  lastWeekDates,
  thisWeekCounts,
  lastWeekCounts,
  thisWeekLabel,
  lastWeekLabel,
  todayIndex,
  month,
  monthName,
}: {
  thisWeekDates: LocalDate[];
  lastWeekDates: LocalDate[];
  thisWeekCounts: DayCount[];
  lastWeekCounts: DayCount[];
  thisWeekLabel: string;
  lastWeekLabel: string;
  /** Which column is today, so the axis can mark it. -1 when out of range. */
  todayIndex: number;
  month: Month;
  monthName: string;
}) {
  const now = alignToWeek(thisWeekDates, thisWeekCounts);
  const previous = alignToWeek(lastWeekDates, lastWeekCounts);

  const nowTotal = now.reduce((sum, value) => sum + value, 0);
  const previousTotal = previous.reduce((sum, value) => sum + value, 0);
  const change = percentChange(nowTotal, previousTotal);

  return (
    <section className={`card ${styles.card}`} aria-labelledby="insights-heading">
      {/* The card is the link. It covers the whole surface rather than sitting
          in a corner, so the thing you click is the thing you looked at. */}
      <Link
        href={`/insights?month=${month}`}
        className={styles.cardLink}
        aria-label={`Insights for all of ${monthName}`}
      />

      <div className={styles.head}>
        <h2 id="insights-heading" className={styles.heading}>
          Insights
        </h2>
      </div>

      <p className={`box ${styles.message}`}>{message(nowTotal, previousTotal, change)}</p>

      {/* --- the week's writing ------------------------------------------ */}
      <p className={`caption ${styles.label}`}>Entries</p>

      <div className={styles.compare}>
        <div className={styles.side}>
          <p className={`${styles.figure} ${styles.figureNow}`}>{nowTotal}</p>
          <p className="caption muted">{thisWeekLabel}</p>
        </div>
        <div className={`${styles.side} ${styles.right}`}>
          <p className={styles.figure}>{previousTotal}</p>
          <p className="caption muted">{lastWeekLabel}</p>
        </div>
      </div>

      <p className={`caption box ${styles.change}`}>
        {change !== null ? (
          <>
            {/* The triangle is shorthand for the words beside it, never
                instead of them. */}
            <span className={change >= 0 ? styles.rise : styles.fall} aria-hidden="true">
              {change >= 0 ? '▲' : '▼'}
            </span>
            <span className={styles.changeValue}>
              {change >= 0 ? '+' : ''}
              {change}%
            </span>
            <span className="muted">from last week</span>
          </>
        ) : (
          <span className="muted">Nothing written last week to compare against.</span>
        )}
      </p>

      <Chart now={now} previous={previous} todayIndex={todayIndex} />

    </section>
  );
}

/**
 * Seven fixed columns, Monday first.
 *
 * Keyed by date rather than by position: the query returns only days that have
 * entries, so a week with a quiet Tuesday comes back six rows long and reading
 * it positionally shifts every later day one column left.
 */
function alignToWeek(dates: LocalDate[], counts: DayCount[]): number[] {
  const byDate = new Map(counts.map((row) => [row.date, row.count]));
  return dates.map((date) => byDate.get(date) ?? 0);
}

function Chart({
  now,
  previous,
  todayIndex,
}: {
  now: number[];
  previous: number[];
  todayIndex: number;
}) {
  const width = 300;
  const height = 104;
  const left = 2;
  const right = 26;
  const top = 10;
  const bottom = 10;

  const peak = Math.max(1, ...now, ...previous);
  // A round top, so the axis reads 15 rather than 13.
  const ceiling = peak <= 5 ? peak : Math.ceil(peak / 5) * 5;

  const x = (index: number) => left + (index * (width - left - right)) / 6;
  const y = (value: number) => height - bottom - (value / ceiling) * (height - top - bottom);
  const line = (series: number[]) =>
    series.map((value, index) => `${x(index)},${y(value)}`).join(' ');

  const ticks = [...new Set([0, Math.round(ceiling / 2), ceiling])];

  return (
    <figure className={`box ${styles.figureWrap}`}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={styles.chart}
        role="img"
        aria-label={`Entries each day, Monday to Sunday. This week ${now.join(', ')}. Last week ${previous.join(', ')}.`}>
        {ticks.map((value) => (
          <g key={value}>
            <line x1={left} y1={y(value)} x2={width - right} y2={y(value)} className={styles.grid} />
            <text x={width - right + 6} y={y(value) + 3.5} className={styles.tick}>
              {value}
            </text>
          </g>
        ))}

        {/* Last week underneath, so this week reads on top of it. */}
        <polyline points={line(previous)} className={styles.prevLine} />
        <polyline points={line(now)} className={styles.nowLine} />
      </svg>

      <ol className={styles.axisLabels}>
        {LETTERS.map((letter, index) => (
          <li
            key={`${letter}-${index}`}
            className={`caption ${index === todayIndex ? styles.todayLetter : 'muted'}`}>
            {letter}
          </li>
        ))}
      </ol>
    </figure>
  );
}

function message(now: number, previous: number, change: number | null): string {
  const name = OWNER_FIRST_NAME;
  if (now === 0 && previous === 0) return `Nothing written either week yet, ${name}.`;
  if (change === null) return `${name}, you have written ${now} this week. Last week was empty.`;
  if (change > 0) return `${name}, you have written more this week so far compared to last week. Great work!`;
  if (change < 0) return `${name}, fewer entries this week than last so far. There is still time.`;
  return `${name}, exactly as many entries as last week so far.`;
}
