import { describe, expect, it } from 'vitest';

import { findMentions, mentionAtCaret } from '@/lib/mentions';

describe('finding the people named in an entry', () => {
  it('takes a single word after @', () => {
    expect(findMentions('Saw @Amma at the temple')).toEqual(['Amma']);
  });

  it('leaves the sentence its punctuation', () => {
    expect(findMentions('Called @Appa.')).toEqual(['Appa']);
    expect(findMentions('With @Kavya, then home')).toEqual(['Kavya']);
  });

  it('takes a known two-word name whole', () => {
    // Without the list there is no way to tell a surname from the next word.
    expect(findMentions('Met @Ravana Yogan today', ['Ravana Yogan'])).toEqual(['Ravana Yogan']);
    expect(findMentions('Met @Ravana Yogan today')).toEqual(['Ravana']);
  });

  it('prefers the longest known name', () => {
    const known = ['Ravana', 'Ravana Yogan'];
    expect(findMentions('@Ravana Yogan called', known)).toEqual(['Ravana Yogan']);
  });

  it('does not match a known name that is only a prefix of the word', () => {
    // "@Amman" is not "Amma" with a letter after it.
    expect(findMentions('@Amman temple', ['Amma'])).toEqual(['Amman']);
  });

  it('keeps the spelling that was written', () => {
    expect(findMentions('saw @amma', ['Amma'])).toEqual(['amma']);
  });

  it('counts a person once however many times they are named', () => {
    expect(findMentions('@Amma cooked, then @amma slept')).toEqual(['Amma']);
  });

  it('ignores an @ inside a word, so an email is not a person', () => {
    expect(findMentions('mail me at yogan@example.com')).toEqual([]);
  });

  it('reads names that are not written in ASCII', () => {
    expect(findMentions('கடைக்கு @அம்மா வந்தாள்')).toEqual(['அம்மா']);
    expect(findMentions('@Zoë came over')).toEqual(['Zoë']);
  });

  it('finds every distinct person, in order', () => {
    expect(findMentions('@Appa and @Amma and @Kavya')).toEqual(['Appa', 'Amma', 'Kavya']);
  });

  it('finds nothing in writing with no mentions', () => {
    expect(findMentions('An ordinary day with nobody in it')).toEqual([]);
  });
});

describe('the mention under the caret', () => {
  it('reports the query typed so far', () => {
    const text = 'Saw @Kav';
    expect(mentionAtCaret(text, text.length)).toEqual({ at: 4, query: 'Kav' });
  });

  it('starts empty on the @ itself', () => {
    const text = 'Saw @';
    expect(mentionAtCaret(text, text.length)).toEqual({ at: 4, query: '' });
  });

  it('survives one space, for a name with two words in it', () => {
    const text = 'Saw @Ravana Yo';
    expect(mentionAtCaret(text, text.length)).toEqual({ at: 4, query: 'Ravana Yo' });
  });

  it('gives up after a second space, because the sentence has moved on', () => {
    const text = 'Saw @Ravana Yogan today';
    expect(mentionAtCaret(text, text.length)).toBeNull();
  });

  it('is nothing when the caret is not in a mention', () => {
    const text = 'An ordinary day';
    expect(mentionAtCaret(text, text.length)).toBeNull();
  });

  it('does not open inside an email address', () => {
    const text = 'write to yogan@exa';
    expect(mentionAtCaret(text, text.length)).toBeNull();
  });

  it('stops at a line break', () => {
    const text = '@Amma\nand then';
    expect(mentionAtCaret(text, text.length)).toBeNull();
  });

  it('reads the mention the caret is inside, not the one after it', () => {
    const text = '@Amma and @Appa';
    expect(mentionAtCaret(text, 5)).toEqual({ at: 0, query: 'Amma' });
  });
});
