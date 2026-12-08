'use client';

import { mdiCheck, mdiClose, mdiPencilOutline } from '@mdi/js';
import { useEffect, useRef, useState, useTransition } from 'react';

import { renameEntry } from '@/app/actions';
import { Icon } from '@/components/icon';

import styles from './entry-title.module.css';

const PLACEHOLDER = 'Untitled entry';

/**
 * The entry's title, and a way to change it.
 *
 * The model proposes; you decide. A summarised title is a guess made from
 * your words by something that was not there, and the one person who knows
 * what the day was called is the one who lived it.
 *
 * Renaming here is permanent in the only sense that matters: it is written to
 * the entry's file, and summarising again will not overwrite it.
 */
export function EntryTitle({
  uid,
  title,
  suggestions,
}: {
  uid: string;
  title: string | null;
  /** The other names the model offered, if it offered any. */
  suggestions: string[];
}) {
  const [saved, setSaved] = useState(title);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title ?? '');
  const [pending, startTransition] = useTransition();
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) field.current?.select();
  }, [editing]);

  const commit = (value: string) => {
    const next = value.trim();
    setEditing(false);
    // Nothing changed is not a save. Writing the file again would touch the
    // entry's timestamp for no reason.
    if (next === (saved ?? '')) return;

    setSaved(next.length > 0 ? next : null);
    startTransition(async () => {
      const result = await renameEntry(uid, next);
      setSaved(result.title);
    });
  };

  const cancel = () => {
    setDraft(saved ?? '');
    setEditing(false);
  };

  // The ones not already in use, so the list never offers the name it has.
  const others = suggestions.filter((suggestion) => suggestion !== saved);

  if (!editing) {
    return (
      <div className={styles.row}>
        <h1 className={`display ${styles.title} ${saved ? '' : styles.untitled}`}>
          {saved ?? PLACEHOLDER}
        </h1>
        <button
          type="button"
          className={styles.edit}
          onClick={() => {
            setDraft(saved ?? '');
            setEditing(true);
          }}
          aria-label="Rename this entry">
          <Icon path={mdiPencilOutline} size={18} />
          <span className={styles.editText}>Rename</span>
        </button>
        {pending ? <span className="caption muted">saving…</span> : null}
      </div>
    );
  }

  return (
    <div className={styles.editor}>
      <div className={styles.field}>
        <input
          ref={field}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter commits, Escape abandons. What the fingers expect, and it
            // is the only way out that does not need the mouse.
            if (event.key === 'Enter') {
              event.preventDefault();
              commit(draft);
            }
            if (event.key === 'Escape') {
              event.preventDefault();
              cancel();
            }
          }}
          placeholder={PLACEHOLDER}
          aria-label="Title of this entry"
          maxLength={120}
          className={styles.input}
        />

        <button type="button" className={styles.save} onClick={() => commit(draft)} aria-label="Save title">
          <Icon path={mdiCheck} size={18} />
        </button>
        <button type="button" className={styles.cancel} onClick={cancel} aria-label="Cancel">
          <Icon path={mdiClose} size={18} />
        </button>
      </div>

      {others.length > 0 ? (
        <div className={styles.suggestions}>
          <span className="caption muted">The model also suggested</span>
          <ul className={styles.chips}>
            {others.map((suggestion) => (
              <li key={suggestion}>
                <button
                  type="button"
                  className={`box ${styles.chip}`}
                  onClick={() => {
                    setDraft(suggestion);
                    field.current?.focus();
                  }}>
                  {suggestion}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="caption muted">
        Written to the entry&rsquo;s file. Summarising again will not change it back. Clear it to
        let the model name this one.
      </p>
    </div>
  );
}
