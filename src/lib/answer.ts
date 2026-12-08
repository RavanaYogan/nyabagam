/**
 * Showing an answer as one line.
 *
 * In a library with tests rather than tucked inside the chat component,
 * because this exact function shipped twice with a broken regex - `\s` written
 * as `s`, which still parses, still typechecks, and quietly collapses every
 * run of the letter s into a space. "₹1,082 spent today, across 1 entry" came
 * out as "₹1,082 pent today, acro 1 entry". A test catches that; a type does
 * not.
 */

/** Below this, a first sentence is a fragment rather than an answer. */
const TOO_SHORT = 12;

/** How much of a long answer is shown when it has no sentence break at all. */
const CLAMP = 160;

export function oneLine(text: string): string {
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (trimmed.length === 0) return '';

  // A full stop that ends a sentence, rather than one inside a number or an
  // abbreviation - "₹1.50" and "7.10" are not two sentences.
  const end = trimmed.search(/[.!?](\s|$)/);
  if (end === -1) return trimmed.slice(0, CLAMP);

  const first = trimmed.slice(0, end + 1);
  // "Yes." on its own is not worth a line. Where the first sentence is that
  // short, the answer is the opening of the whole thing instead.
  return first.length < TOO_SHORT ? trimmed.slice(0, CLAMP) : first;
}
