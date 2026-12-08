import { segments } from '@/lib/highlight';

import styles from './marked-text.module.css';

/**
 * An entry with its names and its tasks drawn.
 *
 * The same component behind the textarea and on the page that reads it back,
 * so a line is highlighted identically while it is being written and after it
 * is saved. Two renderers would drift, and the first time they did, something
 * would be a task in one place and prose in the other.
 *
 * `<mark>` rather than a styled span: this is exactly what the element is for,
 * and it carries the meaning to a screen reader that a background colour
 * cannot.
 */
export function MarkedText({
  text,
  people = [],
  className,
}: {
  text: string;
  /** Known names, so a two-word one is marked whole. */
  people?: readonly string[];
  className?: string;
}) {
  return (
    <>
      {segments(text, people).map((segment, index) => {
        if (segment.kind === 'plain') {
          return <span key={index}>{segment.text}</span>;
        }

        return (
          <mark
            key={index}
            className={[segment.kind === 'task' ? styles.task : styles.mention, className]
              .filter(Boolean)
              .join(' ')}>
            {segment.text}
          </mark>
        );
      })}
    </>
  );
}
