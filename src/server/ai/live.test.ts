import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Extraction against the real model.
 *
 * Kept out of the ordinary suite by its filename convention in CI, but run by
 * hand whenever the prompt changes: the things it checks - a direction, a
 * resolved date, a preserved period - are exactly the ones a prompt edit
 * quietly breaks, and no amount of mocking would catch that.
 */

for (const line of readFileSync('.env.local', 'utf8').split('\n')) {
  const index = line.indexOf('=');
  if (index > 0 && !line.trim().startsWith('#')) {
    process.env[line.slice(0, index).trim()] = line.slice(index + 1).trim();
  }
}

const { extractEntry } = await import('@/server/ai/extract');

/**
 * Skipped unless LIVE=1. It calls the real model, so it costs a request and
 * takes seconds - not something an ordinary `npm test` should do. Run it
 * deliberately when the prompt or the extraction path changes.
 */
describe.skipIf(!process.env.LIVE)('extraction, against the real model', () => {
  it('reads a mixed-language day without inventing precision', async () => {
    const result = await extractEntry({
      rawText:
        'Filled petrol at the bunk for 760. Salary 30000 credited to my account. ' +
        'Appa brought mutton sukka in the evening. Gave 500 to Amma. ' +
        'Took Bruno to the vet on the 14th, paid 450.',
      entryDate: '2026-09-17',
      knownTags: ['money', 'family'],
    });

    const out = [
      `titles : ${JSON.stringify(result.titles)}`,
      `summary: ${result.summary}`,
      `tags   : ${JSON.stringify(result.tags)}`,
      'events :',
      ...result.events.map(
        (e) =>
          `   ${e.action}` +
          ` | ${e.category}` +
          ` | ${e.amount ?? '-'} ${e.amountDirection ?? '-'} ${e.expenseCategory ?? '-'}` +
          ` | ${e.eventDate}${e.eventDateStated ? ' (stated)' : ''}` +
          ` | ${e.timeGranularity}${e.period ? '/' + e.period : ''}` +
          ` | entity=${e.entityName ?? '-'}`,
      ),
    ];
    writeFileSync('live-result.txt', out.join('\n'), 'utf8');

    const find = (needle: string) =>
      result.events.find((event) => event.sourceText.toLowerCase().includes(needle));

    // Direction is the whole reason that column exists.
    expect(find('petrol')?.amountDirection).toBe('spent');
    expect(find('30000')?.amountDirection).toBe('received');
    expect(find('500')?.amountDirection).toBe('spent');

    // Every date is a real date, never the writer's words.
    for (const event of result.events) {
      expect(event.eventDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }

    // "on the 14th" was stated; everything else inherits the entry's day.
    expect(find('14th')?.eventDateStated).toBe(true);
    expect(find('petrol')?.eventDateStated).toBe(false);

    // Never a clock the writer did not write.
    for (const event of result.events) {
      if (event.timeGranularity !== 'exact') expect(event.timeValue).toBeNull();
    }

    // Every amount carries its unit, or the schema would reject the row.
    for (const event of result.events) {
      if (event.amount !== null) expect(event.currency).toBe('INR');
    }
  }, 90_000);
});

const { checkModel } = await import('@/server/ai/health');

describe.skipIf(!process.env.LIVE)('the health check', () => {
  it('reports the model working, and says on what evidence', async () => {
    const health = await checkModel();
    writeFileSync('live-health.txt', JSON.stringify(health, null, 2), 'utf8');

    expect(health.ok, health.ok ? '' : `not ok: ${health.reason}`).toBe(true);
    if (!health.ok) return;

    expect(health.model).toBeTruthy();
    expect(health.ms).toBeGreaterThan(0);
    expect(health.events).toBeGreaterThan(0);
    // An empty notes list is the claim "and it answered correctly". If the
    // model had guessed the direction or invented a clock, that is where it
    // would say so rather than reporting a bare success.
    expect(health.notes).toEqual([]);
  }, 90_000);
});

describe.skipIf(!process.env.LIVE)('Task: lines', () => {
  it('takes the work from the Task line and nowhere else', async () => {
    const result = await extractEntry({
      rawText:
        'Woke up late and spent the evening debugging something annoying. ' +
        'Paid 90 for tea at the office.\n' +
        'Task: fixed the splash screen race in splash.tsx, added month navigation to /insights, ' +
        'wrote the entry_tasks migration',
      entryDate: '2026-09-17',
      knownTags: [],
    });

    writeFileSync('live-tasks.txt', JSON.stringify(result.tasks, null, 2), 'utf8');

    // Three separate pieces of work, split on the commas.
    expect(result.tasks.length).toBe(3);

    const joined = result.tasks.join(' | ').toLowerCase();
    // Identifiers survive exactly. A file name "corrected" is a file name lost.
    expect(joined).toContain('splash.tsx');
    expect(joined).toContain('entry_tasks');
    expect(joined).toContain('/insights');

    // The trap: "spent the evening debugging" is narration, not a Task line.
    // Inferring a task from prose is how this field stops meaning anything.
    expect(joined).not.toContain('woke up');
    expect(result.tasks.some((t) => /debugging something annoying/i.test(t))).toBe(false);

    // The tea is still an ordinary event, and still money.
    const money = result.events.find((e) => e.amount === 90);
    expect(money?.amountDirection).toBe('spent');
  }, 90_000);

  it('returns no tasks for a day with no Task line', async () => {
    const result = await extractEntry({
      rawText: 'Went to the beach with Amma. Ate meen kuzhambu. Good day.',
      entryDate: '2026-09-17',
      knownTags: [],
    });
    expect(result.tasks).toEqual([]);
  }, 90_000);
});
