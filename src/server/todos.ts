import 'server-only';

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { inHome } from '@/server/home';

/**
 * The list of things to do.
 *
 * A file in `profile/`, not a table in `.data/`. The index is derived from
 * `diary/` and is thrown away and rebuilt whenever it looks wrong - a list you
 * typed is not derived from anything and would not come back. It is also not
 * an entry: a diary says what happened, and this says what has not happened
 * yet. Mixing the two would put tomorrow into the record of today.
 *
 * JSON rather than the diary's YAML-and-prose format for the same reason: it
 * is a list of small structured records, not a thing anyone will read as
 * writing.
 */

const PROFILE_DIR = inHome('profile');
const TODOS_PATH = path.join(PROFILE_DIR, 'todos.json');

export type Todo = {
  id: string;
  text: string;
  done: boolean;
  /** ISO timestamps. Kept so the list can be ordered by when it was written. */
  createdAt: string;
  doneAt: string | null;
};

/** How many done items are kept before the oldest are dropped. */
const DONE_KEPT = 20;

export function listTodos(): Todo[] {
  if (!existsSync(TODOS_PATH)) return [];

  try {
    const parsed: unknown = JSON.parse(readFileSync(TODOS_PATH, 'utf8'));
    if (!Array.isArray(parsed)) return [];
    // Filtered rather than trusted: this file can be edited by hand, and a
    // half-written line in it must not take the whole card down.
    return parsed.filter(isTodo);
  } catch {
    return [];
  }
}

function isTodo(value: unknown): value is Todo {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === 'string' &&
    typeof row.text === 'string' &&
    typeof row.done === 'boolean' &&
    typeof row.createdAt === 'string'
  );
}

/**
 * Written through a temporary file.
 *
 * A crash midway through a plain write leaves a truncated file, which parses
 * as nothing and reads as "your list is empty". A rename is atomic, so the
 * list is either the old one or the new one.
 */
function save(todos: Todo[]): void {
  mkdirSync(PROFILE_DIR, { recursive: true });
  const temporary = `${TODOS_PATH}.tmp`;
  writeFileSync(temporary, `${JSON.stringify(todos, null, 2)}\n`, 'utf8');
  renameSync(temporary, TODOS_PATH);
}

export function addTodo(text: string): Todo[] {
  const value = text.trim();
  if (value.length === 0) return listTodos();

  const todos = listTodos();
  // Newest first among the undone, which is the order they are read in.
  todos.unshift({
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
    text: value,
    done: false,
    createdAt: new Date().toISOString(),
    doneAt: null,
  });
  save(todos);
  return todos;
}

/** Ticks or un-ticks one line. Ticking is not deleting; the line stays. */
export function toggleTodo(id: string): Todo[] {
  const todos = listTodos().map((todo) =>
    todo.id === id
      ? { ...todo, done: !todo.done, doneAt: todo.done ? null : new Date().toISOString() }
      : todo,
  );
  save(prune(todos));
  return listTodos();
}

export function removeTodo(id: string): Todo[] {
  const todos = listTodos().filter((todo) => todo.id !== id);
  save(todos);
  return todos;
}

/** Everything ticked, gone. The one destructive action here, and it is asked for. */
export function clearDone(): Todo[] {
  const todos = listTodos().filter((todo) => !todo.done);
  save(todos);
  return todos;
}

/**
 * Keeps the finished list from growing without end.
 *
 * Only the done ones are capped, and only the oldest go. Nothing undone is
 * ever dropped - a list that quietly forgets what you still have to do is
 * worse than no list.
 */
function prune(todos: Todo[]): Todo[] {
  const done = todos.filter((todo) => todo.done);
  if (done.length <= DONE_KEPT) return todos;

  const doomed = new Set(
    done
      .sort((a, b) => (a.doneAt ?? a.createdAt).localeCompare(b.doneAt ?? b.createdAt))
      .slice(0, done.length - DONE_KEPT)
      .map((todo) => todo.id),
  );
  return todos.filter((todo) => !doomed.has(todo.id));
}
