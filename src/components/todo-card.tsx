'use client';

import { mdiCheck, mdiClose, mdiPlus } from '@mdi/js';
import { useOptimistic, useRef, useState, useTransition } from 'react';

import { addTask, clearFinishedTasks, removeTask, toggleTask } from '@/app/actions';
import { Icon } from '@/components/icon';
import type { Todo } from '@/server/todos';

import styles from './todo-card.module.css';

/**
 * What is still to do.
 *
 * The one card on this page that is not a reading of what you already wrote.
 * A diary is a record of what happened; this is the short list of what has
 * not, and it is kept apart from the entries for exactly that reason - a
 * thing you mean to do is not a thing you did.
 *
 * Ticking shows at once and reconciles with the file afterwards. Waiting for
 * a disk write before the box fills makes a list feel broken even when every
 * write succeeds.
 */
export function TodoCard({ todos }: { todos: Todo[] }) {
  const [saved, setSaved] = useState(todos);
  const [pending, startTransition] = useTransition();
  const [shown, apply] = useOptimistic(saved, (current: Todo[], change: Change) =>
    reduce(current, change),
  );

  const [draft, setDraft] = useState('');
  const field = useRef<HTMLInputElement>(null);

  const run = (change: Change, work: () => Promise<Todo[]>) => {
    startTransition(async () => {
      apply(change);
      setSaved(await work());
    });
  };

  const add = (text: string) => {
    const value = text.trim();
    if (value.length === 0) return;
    setDraft('');
    field.current?.focus();
    run({ kind: 'add', text: value }, () => addTask(value));
  };

  const open = shown.filter((todo) => !todo.done);
  const done = shown.filter((todo) => todo.done);

  return (
    <section className={`card ${styles.card}`} aria-labelledby="todo-heading">
      <div className={styles.head}>
        <h2 id="todo-heading" className={styles.heading}>
          To do
        </h2>
        <span className="caption muted">
          {open.length === 0 ? 'all clear' : `${open.length} left`}
        </span>
      </div>

      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          add(draft);
        }}>
        <input
          ref={field}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Something to do"
          aria-label="Add something to do"
          className={styles.input}
          maxLength={200}
        />
        <button
          type="submit"
          className={styles.add}
          disabled={draft.trim().length === 0}
          aria-label="Add">
          <Icon path={mdiPlus} size={18} />
        </button>
      </form>

      {shown.length === 0 ? (
        <p className={`caption muted ${styles.empty}`}>
          Nothing on the list. What is one thing you owe tomorrow?
        </p>
      ) : (
        <ul className={styles.list}>
          {[...open, ...done].map((todo) => (
            <li key={todo.id} className={`${styles.item} ${todo.done ? styles.itemDone : ''}`}>
              {/* The checkbox is the control, not the row: a whole row that
                  toggles makes deleting a line a coin flip. */}
              <button
                type="button"
                className={`${styles.check} ${todo.done ? styles.checked : ''}`}
                onClick={() => run({ kind: 'toggle', id: todo.id }, () => toggleTask(todo.id))}
                aria-pressed={todo.done}
                aria-label={todo.done ? `Mark "${todo.text}" as not done` : `Mark "${todo.text}" as done`}>
                {todo.done ? <Icon path={mdiCheck} size={14} /> : null}
              </button>

              <span className={styles.text}>{todo.text}</span>

              <button
                type="button"
                className={styles.remove}
                onClick={() => run({ kind: 'remove', id: todo.id }, () => removeTask(todo.id))}
                aria-label={`Remove "${todo.text}"`}>
                <Icon path={mdiClose} size={14} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {done.length > 0 ? (
        <button
          type="button"
          className={`caption ${styles.clear}`}
          disabled={pending}
          onClick={() => run({ kind: 'clearDone' }, () => clearFinishedTasks())}>
          Clear {done.length} finished
        </button>
      ) : null}
    </section>
  );
}

type Change =
  | { kind: 'add'; text: string }
  | { kind: 'toggle'; id: string }
  | { kind: 'remove'; id: string }
  | { kind: 'clearDone' };

/**
 * The same rules the server applies, so the optimistic list and the file do
 * not disagree about anything the eye can see.
 */
function reduce(todos: Todo[], change: Change): Todo[] {
  switch (change.kind) {
    case 'add':
      return [
        {
          id: `pending-${change.text}`,
          text: change.text,
          done: false,
          createdAt: new Date().toISOString(),
          doneAt: null,
        },
        ...todos,
      ];
    case 'toggle':
      return todos.map((todo) =>
        todo.id === change.id ? { ...todo, done: !todo.done, doneAt: null } : todo,
      );
    case 'remove':
      return todos.filter((todo) => todo.id !== change.id);
    case 'clearDone':
      return todos.filter((todo) => !todo.done);
  }
}
