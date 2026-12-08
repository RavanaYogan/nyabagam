/**
 * `@name` in what you wrote.
 *
 * A mention is the writer saying who someone is, at the moment of writing,
 * without waiting for a model to infer it. It is plain text in the entry file
 * - nothing is hidden in markup, and the sentence still reads as a sentence in
 * any editor that opens it.
 *
 * Pure string work, away from the database, so the rules about what counts as
 * a name can be tested without one.
 */

/**
 * A name is letters, and may carry the marks that belong inside one.
 *
 * Unicode-aware on purpose: Tamil, Devanagari and accented Latin names are
 * names. `\w` would have cut every one of them at the first character outside
 * ASCII and filed half a person.
 */
const WORD = /[\p{L}][\p{L}\p{M}\p{N}._'’-]*/uy;

/** `@` at a word boundary. Not inside an email address, and not mid-word. */
function isMentionStart(text: string, index: number): boolean {
  if (text[index] !== '@') return false;
  const before = text[index - 1];
  return before === undefined || /[\s(«"'‘“]/u.test(before);
}

/**
 * Every person named in a piece of writing, in the order they appear.
 *
 * `known` is what makes multi-word names possible. "@Ravana Yogan" cannot be
 * told from "@Ravana" followed by a word without knowing that Ravana Yogan is
 * a person - so the longest known name wins, and anything unknown is taken as
 * a single word. That is the difference between a picker that inserts a name
 * and a parser that can read it back.
 *
 * Duplicates are collapsed case-insensitively: naming someone three times in a
 * paragraph is one person in one entry.
 */
export function findMentions(text: string, known: readonly string[] = []): string[] {
  // Longest first, so "Ravana Yogan" is tried before "Ravana".
  const candidates = [...known].sort((a, b) => b.length - a.length);
  const found: string[] = [];
  const seen = new Set<string>();

  for (let index = 0; index < text.length; index += 1) {
    if (!isMentionStart(text, index)) continue;

    const after = text.slice(index + 1);
    const name = matchKnown(after, candidates) ?? matchWord(after);
    if (!name) continue;

    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      found.push(name);
    }
    // Past the whole name, so a second `@` inside it is never a second person.
    index += name.length;
  }

  return found;
}

/** The longest known name this text starts with, ignoring case. */
function matchKnown(after: string, candidates: readonly string[]): string | null {
  for (const candidate of candidates) {
    if (after.length < candidate.length) continue;
    if (after.slice(0, candidate.length).toLowerCase() !== candidate.toLowerCase()) continue;

    // It has to end where a word ends. Otherwise "@Amman" matches "Amma".
    const next = after[candidate.length];
    if (next !== undefined && /[\p{L}\p{N}]/u.test(next)) continue;
    // Returned as the text wrote it, so the spelling in the entry is the
    // spelling that is kept.
    return after.slice(0, candidate.length);
  }
  return null;
}

function matchWord(after: string): string | null {
  WORD.lastIndex = 0;
  const match = WORD.exec(after);
  if (!match) return null;
  // Trailing punctuation belongs to the sentence, not the name: "saw @Amma."
  return match[0].replace(/[.'’-]+$/u, '') || null;
}

/**
 * Where the caret sits inside an unfinished `@name`, if it does.
 *
 * What the picker runs on while you type. Returns the query so far and where
 * the `@` is, so the chosen name can replace exactly the text you typed and
 * nothing either side of it.
 */
export function mentionAtCaret(
  text: string,
  caret: number,
): { at: number; query: string } | null {
  // Back to the `@`, through anything that could still be part of a name.
  // Two words is the limit: a picker that keeps searching backwards through a
  // whole paragraph offers matches for a name nobody is typing.
  let spaces = 0;

  for (let index = caret - 1; index >= 0 && caret - index <= 60; index -= 1) {
    const character = text[index];

    if (character === '@') {
      if (!isMentionStart(text, index)) return null;
      return { at: index, query: text.slice(index + 1, caret) };
    }

    if (character === ' ') {
      spaces += 1;
      // A trailing space still counts as typing the name ("@Ravana |"), but a
      // third word means the sentence has moved on.
      if (spaces > 1) return null;
      continue;
    }

    if (/[\n\t]/u.test(character)) return null;
    if (!/[\p{L}\p{M}\p{N}._'’-]/u.test(character)) return null;
  }

  return null;
}
