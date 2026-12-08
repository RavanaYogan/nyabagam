/**
 * Where the caret is, in pixels, inside a textarea.
 *
 * A textarea will not tell you. The only way to find out is to build a hidden
 * copy of it - same font, same padding, same wrapping, same width - put the
 * text up to the caret into it, and measure where a marker lands. It looks
 * like a trick and it is the standard one; there is no API for this.
 *
 * Used so the `@` menu opens at the word being typed rather than in a corner
 * of the screen, which is the difference between a picker and a dialog.
 */

/** Everything that changes where a character lands. Missing one shifts the menu. */
const COPIED = [
  'boxSizing',
  'width',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'fontFamily',
  'lineHeight',
  'letterSpacing',
  'wordSpacing',
  'textTransform',
  'textIndent',
  'textDecoration',
  'whiteSpace',
  'wordWrap',
  'overflowWrap',
  'wordBreak',
  'tabSize',
] as const;

export type CaretPosition = { top: number; left: number; height: number };

/**
 * The caret's offset from the textarea's own top-left, scroll included.
 *
 * Relative to the element rather than the page: the menu is positioned inside
 * the same box, so a page that scrolls underneath it does not drag it away.
 */
export function caretPosition(field: HTMLTextAreaElement, index: number): CaretPosition {
  const style = window.getComputedStyle(field);
  const mirror = document.createElement('div');

  for (const property of COPIED) {
    mirror.style[property] = style[property];
  }

  // Off-screen but laid out: `display: none` measures nothing at all.
  mirror.style.position = 'absolute';
  mirror.style.visibility = 'hidden';
  mirror.style.top = '0';
  mirror.style.left = '-9999px';
  mirror.style.overflow = 'hidden';
  // A textarea wraps and keeps its line breaks; the mirror has to do both or
  // every line after the first is measured in the wrong place.
  mirror.style.whiteSpace = 'pre-wrap';
  mirror.style.wordWrap = 'break-word';
  mirror.style.height = 'auto';

  mirror.textContent = field.value.slice(0, index);

  // A zero-width marker at the caret. A real character would be measured with
  // its own width and put the menu one letter to the right.
  const marker = document.createElement('span');
  marker.textContent = '​';
  mirror.appendChild(marker);

  document.body.appendChild(mirror);
  const top = marker.offsetTop - field.scrollTop;
  const left = marker.offsetLeft - field.scrollLeft;
  const height = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) || 16;
  document.body.removeChild(mirror);

  return { top, left, height };
}
