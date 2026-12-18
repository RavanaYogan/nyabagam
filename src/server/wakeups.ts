import 'server-only';

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import type { LocalDate } from '@/lib/date';
import { inHome } from '@/server/home';

/**
 * What time you got up.
 *
 * A file in `profile/`, beside the to-do list and for the same reason: it is
 * something you told the app, not something derived from `diary/`, so it must
 * survive the index being deleted and rebuilt.
 *
 * It is deliberately not extracted from the writing. A model reading "woke up
 * late" and turning it into 08:40 would be inventing a number, and a streak
 * built on invented numbers is worse than no streak - you would stop trusting
 * the one thing a habit tracker has to be, which is true.
 */

const PROFILE_DIR = inHome('profile');
const WAKEUPS_PATH = path.join(PROFILE_DIR, 'wakeups.json');

/** 24-hour `HH:MM`. The only format stored, so comparison is a string compare. */
export type ClockTime = string;

/**
 * Where a time came from.
 *
 * `you` was typed into the card. `diary` was read out of an entry that named
 * an hour. The difference decides who wins on a sync: a time you typed is
 * never overwritten by one read out of the writing, because you were there.
 */
export type WakeupSource = 'you' | 'diary';

export type Wakeup = { date: LocalDate; time: ClockTime; source: WakeupSource };

export type WakeupLog = {
  /** The time you are aiming to be up by. */
  target: ClockTime;
  /** One per day, newest first. */
  days: Wakeup[];
};

/** Six in the morning, until you say otherwise. */
export const DEFAULT_TARGET: ClockTime = '06:00';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isClockTime(value: unknown): value is ClockTime {
  return typeof value === 'string' && TIME.test(value);
}

export function readWakeups(): WakeupLog {
  if (!existsSync(WAKEUPS_PATH)) return { target: DEFAULT_TARGET, days: [] };

  try {
    const parsed: unknown = JSON.parse(readFileSync(WAKEUPS_PATH, 'utf8'));
    if (typeof parsed !== 'object' || parsed === null) return { target: DEFAULT_TARGET, days: [] };

    const row = parsed as Record<string, unknown>;
    const days = Array.isArray(row.days) ? row.days.filter(isWakeup) : [];
    return {
      target: isClockTime(row.target) ? row.target : DEFAULT_TARGET,
      // Sorted here rather than trusted: the file can be edited by hand, and
      // a streak read off an unsorted list is a different number every time.
      days: days.map(withSource).sort((a, b) => b.date.localeCompare(a.date)),
    };
  } catch {
    // A file that will not parse is not an empty log, but it is the only thing
    // the card can draw. It is never overwritten until you log something.
    return { target: DEFAULT_TARGET, days: [] };
  }
}

function isWakeup(value: unknown): value is Wakeup {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.date === 'string' && isClockTime(row.time);
}

/** A log written before sources existed was all hand-typed, so that is what it becomes. */
function withSource(day: Wakeup): Wakeup {
  return { ...day, source: day.source === 'diary' ? 'diary' : 'you' };
}

/** Atomic, like the to-do list: a half-written log reads as no log at all. */
function save(log: WakeupLog): void {
  mkdirSync(PROFILE_DIR, { recursive: true });
  const temporary = `${WAKEUPS_PATH}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(log, null, 2)}\n`, 'utf8');
  renameSync(temporary, WAKEUPS_PATH);
}

/** One entry per day. Logging the same day again corrects it rather than adding to it. */
export function setWakeup(
  date: LocalDate,
  time: ClockTime,
  source: WakeupSource = 'you',
): WakeupLog {
  if (!isClockTime(time)) throw new Error(`"${time}" is not a time of day.`);

  const log = readWakeups();
  const days = log.days.filter((day) => day.date !== date);
  days.push({ date, time, source });
  days.sort((a, b) => b.date.localeCompare(a.date));

  const next = { ...log, days };
  save(next);
  return next;
}

/**
 * Fills the log from times the entries actually named.
 *
 * Only days you have not already typed yourself. A sync catching up a month of
 * writing must never quietly replace an hour you entered by hand with one a
 * model read out of a sentence - so a `you` day is left exactly as it is, and
 * everything else is refreshed from the diary.
 *
 * Returns how many days changed, because "synced" with no number is a claim
 * rather than a result.
 */
export function mergeFromDiary(times: { date: LocalDate; time: ClockTime }[]): {
  log: WakeupLog;
  added: number;
} {
  const log = readWakeups();
  const byDate = new Map(log.days.map((day) => [day.date, day]));
  let added = 0;

  for (const { date, time } of times) {
    if (!isClockTime(time)) continue;
    const existing = byDate.get(date);
    if (existing?.source === 'you') continue;
    if (existing?.time === time) continue;
    byDate.set(date, { date, time, source: 'diary' });
    added += 1;
  }

  if (added === 0) return { log, added: 0 };

  const next = {
    ...log,
    days: [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)),
  };
  save(next);
  return { log: next, added };
}

export function clearWakeup(date: LocalDate): WakeupLog {
  const log = readWakeups();
  const next = { ...log, days: log.days.filter((day) => day.date !== date) };
  save(next);
  return next;
}

export function setTarget(target: ClockTime): WakeupLog {
  if (!isClockTime(target)) throw new Error(`"${target}" is not a time of day.`);
  const next = { ...readWakeups(), target };
  save(next);
  return next;
}
