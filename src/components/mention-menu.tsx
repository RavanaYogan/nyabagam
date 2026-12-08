'use client';

import { mdiAccount, mdiAccountPlusOutline } from '@mdi/js';

import { Icon } from '@/components/icon';
import type { CaretPosition } from '@/lib/caret';

import styles from './mention-menu.module.css';

/**
 * The people you could be naming.
 *
 * Opens at the caret while an `@` is being typed. Everyone already in the
 * diary is one keystroke away, spelt the way they were spelt last time - which
 * is the point: "Amma" and "amma" and "Ammaa" were three people on the People
 * card, and nobody typed a third one on purpose.
 *
 * A name that matches nothing is offered as a new person rather than refused.
 * The diary is yours; it does not get to say who is in your life.
 */
export function MentionMenu({
  matches,
  query,
  highlight,
  position,
  onPick,
  onHighlight,
}: {
  matches: string[];
  query: string;
  highlight: number;
  /** Where the `@` is, so the menu opens on the word rather than in a corner. */
  position: CaretPosition;
  onPick: (name: string) => void;
  onHighlight: (index: number) => void;
}) {
  // Adding is offered when what you typed is not already exactly someone's
  // name - not merely when nothing matched, or "@Ravan" could never become a
  // new person while "Ravana" exists.
  const exact = matches.some((name) => name.toLowerCase() === query.trim().toLowerCase());
  const adding = query.trim().length > 0 && !exact;
  const options = adding ? [...matches, query.trim()] : matches;

  if (options.length === 0) return null;

  return (
    <ul
      className={styles.menu}
      role="listbox"
      aria-label="People"
      style={{ top: position.top + position.height + 6, left: position.left }}>
      {options.map((name, index) => {
        const isNew = adding && index === options.length - 1;

        return (
          <li key={`${name}-${index}`} role="presentation">
            <button
              type="button"
              role="option"
              aria-selected={index === highlight}
              className={`${styles.option} ${index === highlight ? styles.active : ''}`}
              // Mouse down, not click: click fires after the textarea has
              // already lost focus, and the caret we are about to write at
              // goes with it.
              onMouseDown={(event) => {
                event.preventDefault();
                onPick(name);
              }}
              onMouseEnter={() => onHighlight(index)}>
              <span className={`${styles.badge} ${isNew ? styles.newBadge : ''}`} aria-hidden="true">
                <Icon path={isNew ? mdiAccountPlusOutline : mdiAccount} size={15} />
              </span>

              <span className={styles.name}>{name}</span>
              {isNew ? <span className={`caption ${styles.note}`}>new person</span> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
