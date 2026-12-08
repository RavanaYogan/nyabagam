import { findMentions } from '@/lib/mentions';

/**
 * Splitting an entry into the parts that should look like something.
 *
 * Two things in a diary are not prose: the people you named, and the work you
 * marked as done. Both are already plain text in the file - this only decides
 * where they start and stop, so the same rule draws them in the editor and on
 * the page. One function, or the two would drift and a line would be a task
 * while you wrote it and ordinary prose when you read it back.
 */

export type SegmentKind = 'plain' | 'mention' | 'task';

export type Segment = { text: string; kind: SegmentKind };

/** A line the writer marked as work done. The same prefix the model reads. */
const TASK_LINE = /^\s*task:/i;

export function isTaskLine(line: string): boolean {
  return TASK_LINE.test(line);
}

/**
 * The whole entry, in order, with nothing added or dropped.
 *
 * Joining every segment's text must give back exactly the input - the editor
 * draws these behind a textarea holding the real characters, so a segment that
 * lost a space would slide the highlight off the word it belongs to.
 *
 * A task line is taken whole rather than split further. A highlighter does not
 * stop for a name in the middle of the line, and a mark inside a mark is two
 * claims about one piece of text.
 */
export function segments(text: string, known: readonly string[] = []): Segment[] {
  const out: Segment[] = [];

  // Split on newlines but keep them, because they are part of the text and the
  // backdrop has to wrap exactly where the textarea does.
  for (const [index, line] of text.split('\n').entries()) {
    if (index > 0) push(out, '\n', 'plain');

    if (isTaskLine(line)) {
      push(out, line, 'task');
      continue;
    }
    for (const segment of splitMentions(line, known)) push(out, segment.text, segment.kind);
  }

  return out.filter((segment) => segment.text.length > 0);
}

/** Runs of ordinary text and the `@names` between them. */
function splitMentions(line: string, known: readonly string[]): Segment[] {
  const names = findMentions(line, known);
  if (names.length === 0) return [{ text: line, kind: 'plain' }];

  const out: Segment[] = [];
  let cursor = 0;

  while (cursor < line.length) {
    const at = line.indexOf('@', cursor);
    if (at === -1) break;

    // Which name this `@` introduces, if any. Matched against the names the
    // parser already found, so the two can never disagree about where one ends.
    const after = line.slice(at + 1);
    const name = names.find(
      (candidate) => after.slice(0, candidate.length).toLowerCase() === candidate.toLowerCase(),
    );

    if (!name) {
      cursor = at + 1;
      continue;
    }

    if (at > cursor) out.push({ text: line.slice(cursor, at), kind: 'plain' });
    out.push({ text: line.slice(at, at + 1 + name.length), kind: 'mention' });
    cursor = at + 1 + name.length;
  }

  if (cursor < line.length) out.push({ text: line.slice(cursor), kind: 'plain' });
  return out;
}

/** Runs of the same kind are merged, so the markup is one span per stretch. */
function push(out: Segment[], text: string, kind: SegmentKind): void {
  const last = out[out.length - 1];
  if (last && last.kind === kind) last.text += text;
  else out.push({ text, kind });
}
