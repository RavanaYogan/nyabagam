import { describe, expect, it } from 'vitest';

import { oneLine } from '@/lib/answer';

describe('an answer as one line', () => {
  it('leaves the letters alone', () => {
    // The regression this file exists for: `\s` written as `s` ate every run
    // of the letter and shipped "₹1,082 pent today, acro 1 entry".
    expect(oneLine('₹1,082 spent today, across 1 entry.')).toBe(
      '₹1,082 spent today, across 1 entry.',
    );
    expect(oneLine('Sunday was a slow, silly, sleepless mess.')).toBe(
      'Sunday was a slow, silly, sleepless mess.',
    );
  });

  it('takes the first sentence and drops the rest', () => {
    expect(oneLine('You spent ₹300. It went on petrol and tea.')).toBe('You spent ₹300.');
  });

  it('does not split a number in half', () => {
    // "₹1.50" and "7.10" are full stops inside numbers, not sentence ends.
    expect(oneLine('You were up at 7.10 that morning, earlier than usual.')).toBe(
      'You were up at 7.10 that morning, earlier than usual.',
    );
    expect(oneLine('₹1.50 spent on sweets that day, across 1 entry.')).toBe(
      '₹1.50 spent on sweets that day, across 1 entry.',
    );
  });

  it('collapses the whitespace it is given', () => {
    expect(oneLine('  ₹40   spent\n  today.  ')).toBe('₹40 spent today.');
  });

  it('keeps going when the first sentence is a fragment', () => {
    // "Yes." alone answers nothing worth reading.
    expect(oneLine('Yes. You saw Amma on the 14th.')).toBe('Yes. You saw Amma on the 14th.');
  });

  it('clamps an answer with no sentence break', () => {
    const long = `${'word '.repeat(60)}`;
    expect(oneLine(long).length).toBeLessThanOrEqual(160);
  });

  it('has nothing to say about nothing', () => {
    expect(oneLine('   ')).toBe('');
  });
});
