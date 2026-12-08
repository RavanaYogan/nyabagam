import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

/**
 * The whole summarise path, end to end, against the real model.
 *
 * Runs in a scratch directory so it never touches the real diary or the real
 * index: `process.cwd()` is what the database and the diary store both read,
 * so moving it is enough to sandbox the lot.
 */

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const index = line.indexOf('=');
  if (index > 0 && !line.trim().startsWith('#')) {
    process.env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
}

const project = process.cwd();
const scratch = mkdtempSync(path.join(tmpdir(), 'nyabagam-'));

// The migration runner reads src/db/migrations relative to cwd, so the schema
// has to come along.
const migrations = path.join(scratch, 'src', 'db', 'migrations');
rmSync(migrations, { recursive: true, force: true });
const sourceMigrations = path.join(project, 'src', 'db', 'migrations');
const { mkdirSync, copyFileSync } = await import('node:fs');
mkdirSync(migrations, { recursive: true });
for (const file of readdirSync(sourceMigrations)) {
  copyFileSync(path.join(sourceMigrations, file), path.join(migrations, file));
}

process.chdir(scratch);

const { createEntry } = await import('@/db/repositories/entries');
const { summarizeEntry } = await import('@/server/processing/summarize');
const { getEntryByUid } = await import('@/db/repositories/entries');
const { listEventsForEntry } = await import('@/db/repositories/events');
const { parseEntryFile } = await import('@/server/diary');

afterAll(() => {
  process.chdir(project);
  try {
    rmSync(scratch, { recursive: true, force: true });
  } catch {
    // Windows will not unlink a file that is still open, and the SQLite handle
    // outlives the test. The directory is under the OS temp folder and is
    // collected there; failing the run over it would report a working pipeline
    // as broken.
  }
});

/**
 * Skipped unless LIVE=1. It calls the real model, so it costs a request and
 * takes seconds - not something an ordinary `npm test` should do. Run it
 * deliberately when the prompt or the extraction path changes.
 */
describe.skipIf(!process.env.LIVE)('summarize, end to end', () => {
  it('writes the structure to the database and back out to the file', async () => {
    const uid = '20260917-1030';
    await createEntry({
      uid,
      entryDate: '2026-09-17',
      rawText: 'Filled petrol at the bunk for 760. Salary 30000 credited. Gave 500 to Amma.',
    });

    const outcome = await summarizeEntry(uid);
    expect(outcome.ok, outcome.ok ? '' : `summarize failed: ${outcome.reason}`).toBe(true);

    // The row
    const entry = await getEntryByUid(uid);
    expect(entry?.processingStatus).toBe('ready');
    expect(entry?.title).toBeTruthy();
    expect(entry?.summary).toBeTruthy();

    const events = await listEventsForEntry(entry!.id);
    const money = events.filter((event) => event.amount !== null);
    expect(money.length).toBeGreaterThanOrEqual(3);

    const spent = money.filter((e) => e.amountDirection === 'spent');
    const received = money.filter((e) => e.amountDirection === 'received');
    expect(spent.reduce((sum, e) => sum + (e.amount ?? 0), 0)).toBe(1260);
    expect(received.reduce((sum, e) => sum + (e.amount ?? 0), 0)).toBe(30000);
    // Every amount kept its unit, or the schema would have rejected the insert.
    for (const event of money) expect(event.currency).toBe('INR');

    // The file, which is the actual record
    const file = path.join(scratch, 'diary', `${uid}.md`);
    expect(existsSync(file), 'the entry file should have been rewritten').toBe(true);

    const parsed = parseEntryFile(readFileSync(file, 'utf8'), `${uid}.md`);
    expect(parsed.front.processing).toBe('ready');
    expect(parsed.front.title).toBe(entry?.title);
    expect(parsed.front.events.length).toBe(events.length);
    expect(parsed.body).toContain('Filled petrol');

    // A fresh clone must not have to call the model again, so the derived
    // structure has to be in the file and not only in the index.
    const fromFile = parsed.front.events.filter((e) => e.amount !== null);
    expect(fromFile.some((e) => e.direction === 'received' && e.amount === 30000)).toBe(true);
    expect(fromFile.some((e) => e.direction === 'spent' && e.amount === 500)).toBe(true);
  }, 120_000);
});

describe.skipIf(!process.env.LIVE)('a Task: line, end to end', () => {
  it('reaches the database and the file, in order', async () => {
    const uid = '20260917-1400';
    const created = await createEntry({
      uid,
      entryDate: '2026-09-17',
      rawText:
        'Quiet day otherwise.\n' +
        'Task: added the entry_tasks table, wired tasks into diary.ts, bumped the prompt to v6',
    });

    const outcome = await summarizeEntry(uid);
    expect(outcome.ok, outcome.ok ? '' : `failed: ${outcome.reason}`).toBe(true);

    const { listTasksForEntry } = await import('@/db/repositories/entry-tasks');
    const tasks = await listTasksForEntry(created.id);
    expect(tasks.length).toBe(3);
    // Order is the order they were written, which is the order they were done.
    expect(tasks[0].toLowerCase()).toContain('entry_tasks');
    expect(tasks[2].toLowerCase()).toContain('v6');
    // Identifiers untouched: a file name "corrected" is a file name lost.
    expect(tasks.join(' ')).toContain('diary.ts');

    // And out to the file, so a fresh clone has them without calling a model.
    const file = path.join(scratch, 'diary', `${uid}.md`);
    const parsed = parseEntryFile(readFileSync(file, 'utf8'), `${uid}.md`);
    expect(parsed.front.tasks).toEqual(tasks);
  }, 120_000);

  it('leaves tasks empty when there is no Task line', async () => {
    const uid = '20260917-1500';
    const created = await createEntry({
      uid,
      entryDate: '2026-09-17',
      rawText: 'Went to the beach with Amma and ate meen kuzhambu.',
    });
    const outcome = await summarizeEntry(uid);
    expect(outcome.ok).toBe(true);

    const { listTasksForEntry } = await import('@/db/repositories/entry-tasks');
    expect(await listTasksForEntry(created.id)).toEqual([]);
  }, 120_000);
});
