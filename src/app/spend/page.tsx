import Link from 'next/link';

import { MonthNav } from '@/components/month-nav';
import { expenseMeta, isExpenseCategory, type ExpenseCategory } from '@/constants/expenses';
import type { AmountDirection } from '@/db/repositories/events';
import {
  listExpenses,
  moneyByDay,
  moneyFlow,
  spendByExpense,
  firstEntryDate,
  type DayMoney,
  type ExpenseLine,
  type ExpenseSlice,
} from '@/db/repositories/insights';
import { formatAmount, formatDayMonth } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { clampMonth, earliestMonth, monthTitle, rangeFor, toMonth } from '@/lib/period';

import styles from './spend.module.css';

export const dynamic = 'force-dynamic';

/**
 * What the money was for.
 *
 * `category` says what the day was about; this says what the rupees bought,
 * which is a different question - petrol and vegetables are both "other" under
 * the first one, so a spending breakdown built on it says nothing.
 *
 * One screen serves both directions, because spent and received are the same
 * question asked of opposite halves of one column.
 */
export default async function SpendPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; direction?: string; category?: string }>;
}) {
  const params = await searchParams;
  const earliest = earliestMonth(await firstEntryDate());
  const month = clampMonth(toMonth(params.month), earliest);
  const range = rangeFor(month);
  const direction: AmountDirection = params.direction === 'received' ? 'received' : 'spent';
  const drilldown: ExpenseCategory | null =
    params.category && isExpenseCategory(params.category) ? params.category : null;

  let slices: ExpenseSlice[] = [];
  let lines: ExpenseLine[] = [];
  let byDay: DayMoney[] = [];
  let total = 0;
  let loadError: string | null = null;

  try {
    const flow = await moneyFlow(range);
    total = direction === 'spent' ? flow.spent : flow.received;

    if (drilldown) {
      lines = await listExpenses(range, direction, drilldown);
    } else {
      [slices, byDay] = await Promise.all([spendByExpense(range, direction), moneyByDay(range)]);
    }
  } catch (error) {
    loadError = reportLoadFailure('spend', error);
  }

  const word = direction === 'spent' ? 'Spent' : 'Received';
  const biggest = slices[0]?.total ?? 0;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1 className="display">{word}</h1>
          <p className="caption muted">{monthTitle(month)}</p>
        </div>
        <MonthNav month={month} base={`/spend?direction=${direction}`} earliest={earliest} />
      </header>

      {/* The other half of the same column is one tap away, never added in. */}
      <nav className={styles.toggle} aria-label="Direction">
        {(['spent', 'received'] as const).map((option) => (
          <Link
            key={option}
            href={`/spend?month=${month}&direction=${option}`}
            className={`${styles.option} ${option === direction ? styles.current : ''}`}
            aria-current={option === direction ? 'page' : undefined}>
            {option === 'spent' ? 'Spent' : 'Received'}
          </Link>
        ))}
      </nav>

      {loadError ? <p className={styles.bad} role="alert">{loadError}</p> : null}

      {!loadError && drilldown ? (
        <>
          <Link href={`/spend?month=${month}&direction=${direction}`} className="caption muted">
            &larr; All {word.toLowerCase()}
          </Link>
          <h2 className="title">
            {expenseMeta(drilldown).emoji} {expenseMeta(drilldown).label}
          </h2>

          {lines.length === 0 ? (
            <p className="secondary">Nothing here this month.</p>
          ) : (
            <ul className={styles.lines}>
              {lines.map((line) => (
                <li key={line.id}>
                  {/* Every figure opens the entry it came from. A number you
                      cannot trace is a number you cannot check. */}
                  <Link href={`/day/${line.entryUid}`} className={styles.line}>
                    <span className={styles.lineHead}>
                      <span className="label">{line.action}</span>
                      <span className="label">{formatAmount(line.amount)}</span>
                    </span>
                    <span className="caption muted">
                      {formatDayMonth(line.date)}
                      {line.entityName ? ` · ${line.entityName}` : ''}
                    </span>
                    <span className={`caption muted ${styles.source}`}>
                      &ldquo;{line.sourceText}&rdquo;
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      {!loadError && !drilldown ? (
        <>
          <p className={styles.total}>
            <span className="display">{formatAmount(total) ?? '₹0'}</span>
          </p>

          {slices.length === 0 ? (
            <p className="secondary">
              Nothing {direction} this month that the diary knows about. Amounts appear here once
              their entry has been summarized.
            </p>
          ) : (
            <ul className={styles.slices}>
              {slices.map((slice) => {
                const meta = expenseMeta(slice.expenseCategory);
                return (
                  <li key={slice.expenseCategory}>
                    <Link
                      href={`/spend?month=${month}&direction=${direction}&category=${slice.expenseCategory}`}
                      className={styles.slice}>
                      <span className={styles.emoji} aria-hidden="true">{meta.emoji}</span>
                      <span className={styles.sliceBody}>
                        <span className={styles.sliceHead}>
                          {/* Named, then coloured. The bar repeats the label,
                              it does not replace it. */}
                          <span className="label">{meta.label}</span>
                          <span className="label">{formatAmount(slice.total)}</span>
                        </span>
                        <span className={styles.track}>
                          <span
                            className={styles.fill}
                            style={{
                              width: `${Math.max(3, (slice.total / biggest) * 100)}%`,
                              background: `light-dark(${meta.light}, ${meta.dark})`,
                            }}
                          />
                        </span>
                        <span className="caption muted">
                          {slice.count} {slice.count === 1 ? 'time' : 'times'}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}

          {byDay.length > 0 ? (
            <section aria-labelledby="days">
              <h2 id="days" className="title">Day by day</h2>
              {/* A month total says how much went out; this says which days it
                  went out on, which is the question actually asked. */}
              <ul className={styles.days}>
                {byDay.map((day) => (
                  <li key={day.date} className={styles.day}>
                    <span className="caption">{formatDayMonth(day.date)}</span>
                    <span className="caption muted">
                      {day.spent > 0 ? `${formatAmount(day.spent)} out` : ''}
                      {day.spent > 0 && day.received > 0 ? ' · ' : ''}
                      {day.received > 0 ? `${formatAmount(day.received)} in` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
