import { describe, expect, it } from 'vitest';

import { isTaskLine, segments } from '@/lib/highlight';

/** What the editor relies on: the parts put back together are the original. */
function rejoin(text: string, known: string[] = []): string {
  return segments(text, known)
    .map((segment) => segment.text)
    .join('');
}

describe('splitting an entry into its parts', () => {
  it('gives back exactly what it was given', () => {
    const text = 'Saw @Amma.\nTask: fixed the splash race\n\nThen home with @Kavya  ';
    expect(rejoin(text)).toBe(text);
  });

  it('marks a name', () => {
    expect(segments('Saw @Amma today')).toEqual([
      { text: 'Saw ', kind: 'plain' },
      { text: '@Amma', kind: 'mention' },
      { text: ' today', kind: 'plain' },
    ]);
  });

  it('marks a whole Task line, name and all', () => {
    // A highlighter does not stop for a name in the middle of the line.
    expect(segments('Task: paired with @Kavya on the parser')).toEqual([
      { text: 'Task: paired with @Kavya on the parser', kind: 'task' },
    ]);
  });

  it('knows a Task line however it was capitalised or indented', () => {
    expect(isTaskLine('Task: x')).toBe(true);
    expect(isTaskLine('  task: x')).toBe(true);
    expect(isTaskLine('TASK: x')).toBe(true);
    expect(isTaskLine('A task: not this one')).toBe(false);
  });

  it('keeps the line breaks between parts', () => {
    expect(segments('@Amma\nTask: shipped it')).toEqual([
      { text: '@Amma', kind: 'mention' },
      { text: '\n', kind: 'plain' },
      { text: 'Task: shipped it', kind: 'task' },
    ]);
  });

  it('takes a two-word name whole when it is known', () => {
    expect(segments('Met @Ravana Yogan there', ['Ravana Yogan'])).toEqual([
      { text: 'Met ', kind: 'plain' },
      { text: '@Ravana Yogan', kind: 'mention' },
      { text: ' there', kind: 'plain' },
    ]);
  });

  it('leaves an email alone', () => {
    expect(segments('write to yogan@example.com')).toEqual([
      { text: 'write to yogan@example.com', kind: 'plain' },
    ]);
  });

  it('marks every name on a line', () => {
    expect(segments('@Appa and @Amma').filter((part) => part.kind === 'mention')).toEqual([
      { text: '@Appa', kind: 'mention' },
      { text: '@Amma', kind: 'mention' },
    ]);
  });

  it('has nothing to say about ordinary prose', () => {
    expect(segments('An ordinary day')).toEqual([{ text: 'An ordinary day', kind: 'plain' }]);
  });
});
