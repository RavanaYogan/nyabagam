import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { checkModel } from '@/server/ai/health';

/**
 * The path taken before anyone has a key, which is the first thing a new
 * install hits. No network: this is exactly the case where nothing should be
 * sent anywhere.
 */

const saved = process.env.GEMINI_API_KEY;

beforeEach(() => {
  delete process.env.GEMINI_API_KEY;
});

afterEach(() => {
  if (saved === undefined) delete process.env.GEMINI_API_KEY;
  else process.env.GEMINI_API_KEY = saved;
});

describe('the health check without a key', () => {
  it('says so plainly and costs nothing', async () => {
    const health = await checkModel();

    expect(health.ok).toBe(false);
    if (health.ok) return;

    expect(health.reason).toContain('GEMINI_API_KEY');
    // Not retryable: pressing again cannot conjure a key, and telling someone
    // to try again when the fix is a config file wastes their afternoon.
    expect(health.retryable).toBe(false);
    // Nothing was sent, so there is no round trip to report.
    expect(health.ms).toBe(0);
  });

  it('points at the fix, and says what still works without one', async () => {
    const health = await checkModel();
    if (health.ok) throw new Error('expected no key');

    expect(health.reason).toMatch(/\.env\.local/);
    // A diary with no key is still a diary. Writing, reading, the calendar,
    // insights and keyword search all work; only the derived layer waits.
    expect(health.reason).toMatch(/without it/i);
  });
});
