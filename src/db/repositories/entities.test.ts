import { describe, expect, it } from 'vitest';

import { canonicalise, cleanSurface, preferredName } from '@/db/repositories/entities';

describe('one person, however they were written', () => {
  it('ignores case', () => {
    expect(canonicalise('Amma')).toBe('amma');
    expect(canonicalise('amma')).toBe('amma');
    expect(canonicalise('AMMA')).toBe('amma');
  });

  it('ignores the @ that marks a mention', () => {
    // The bug this file exists for: the model, reading "@Amma" in the raw
    // text, extracted it verbatim and made a second Amma - two rows that
    // never met, splitting one person's history between them.
    expect(canonicalise('@Amma')).toBe('amma');
    expect(canonicalise('@amma')).toBe('amma');
    expect(canonicalise('Amma')).toBe('amma');
  });

  it('ignores the punctuation a sentence leaves on a name', () => {
    expect(canonicalise('Amma,')).toBe('amma');
    expect(canonicalise('"Amma"')).toBe('amma');
    expect(canonicalise('(Appa)')).toBe('appa');
  });

  it('still collapses articles and possessives', () => {
    expect(canonicalise('my bike')).toBe('bike');
    expect(canonicalise("Amma's")).toBe('amma');
  });

  it('keeps two different people apart', () => {
    expect(canonicalise('@Amma')).not.toBe(canonicalise('Periyamma'));
    expect(canonicalise('Chinnamma')).not.toBe(canonicalise('Chinnama'));
  });

  it('holds a name together across scripts', () => {
    expect(canonicalise('@அம்மா')).toBe('அம்மா');
    expect(canonicalise('@Zoë')).toBe('zoë');
  });
});

describe('what to call them', () => {
  it('keeps the capitals, unlike the canonical form', () => {
    expect(cleanSurface('@Amma')).toBe('Amma');
    expect(cleanSurface('  Shiva anna  ')).toBe('Shiva anna');
  });

  it('drops a stored name that still has its marker on it', () => {
    expect(preferredName('@amma', 'Amma')).toBe('Amma');
    expect(preferredName('@Amma', 'amma')).toBe('Amma');
  });

  it('prefers the properly capitalised spelling', () => {
    expect(preferredName('amma', 'Amma')).toBe('Amma');
  });

  it('does not downgrade a good name to a hurried one', () => {
    expect(preferredName('Amma', 'amma')).toBe('Amma');
    expect(preferredName('Shiva anna', 'shiva anna')).toBe('Shiva anna');
  });

  it('leaves equally good spellings alone, so the label does not flicker', () => {
    expect(preferredName('Amma', 'Amma')).toBe('Amma');
    expect(preferredName('senior', 'senior')).toBe('senior');
  });
});
