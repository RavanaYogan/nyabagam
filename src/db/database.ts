import 'server-only';

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { inHome } from '@/server/home';

/**
 * The index.
 *
 * Everything in here is derived from `diary/` and can be thrown away: it is
 * rebuilt on demand and is never the only copy of anything. That is what lets
 * the rest of the app treat a broken database as an inconvenience rather than
 * a disaster, and it is why no error in this file will ever suggest deleting
 * something a person wrote.
 *
 * node:sqlite is synchronous. The async surface is kept because it costs
 * nothing and leaves room to move off it, and because every caller is already
 * in an async server function.
 */

const DATA_DIR = inHome('.data');
const DATABASE_PATH = path.join(DATA_DIR, 'nyabagam.db');
const MIGRATIONS_DIR = path.join(process.cwd(), 'src', 'db', 'migrations');

export type SqlValue = string | number | bigint | null | undefined | boolean | Uint8Array;
export type RunResult = { lastInsertRowId: number; changes: number };

export type Database = {
  all<T>(sql: string, ...params: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, ...params: SqlValue[]): Promise<T | null>;
  run(sql: string, ...params: SqlValue[]): Promise<RunResult>;
  exec(sql: string): Promise<void>;
  transaction(body: () => Promise<void>): Promise<void>;
};

/**
 * `undefined` reaches here whenever an optional field was simply absent rather
 * than explicitly null, and the driver rejects it. SQL has one word for "no
 * value"; the alternative is every caller remembering `?? null`.
 */
function bind(params: SqlValue[]): (string | number | bigint | null | Uint8Array)[] {
  return params.map((value) => {
    if (value === undefined) return null;
    // SQLite has no boolean type; the schema stores 0 and 1.
    if (typeof value === 'boolean') return value ? 1 : 0;
    return value;
  });
}

/** Counts come back as bigint on some builds. Nothing here approaches 2^53. */
function toNumber(value: number | bigint): number {
  return typeof value === 'bigint' ? Number(value) : value;
}

function wrap(db: DatabaseSync): Database {
  return {
    async all<T>(sql: string, ...params: SqlValue[]): Promise<T[]> {
      return db.prepare(sql).all(...bind(params)) as T[];
    },

    async first<T>(sql: string, ...params: SqlValue[]): Promise<T | null> {
      return (db.prepare(sql).get(...bind(params)) as T | undefined) ?? null;
    },

    async run(sql: string, ...params: SqlValue[]): Promise<RunResult> {
      const result = db.prepare(sql).run(...bind(params));
      return {
        lastInsertRowId: toNumber(result.lastInsertRowid),
        changes: toNumber(result.changes),
      };
    },

    async exec(sql: string): Promise<void> {
      db.exec(sql);
    },

    /**
     * Rolled back on any throw. A soft delete clears four child tables and a
     * half-applied one would orphan rows that retrieval would still answer
     * from, so this is not optional anywhere it is used.
     */
    async transaction(body: () => Promise<void>): Promise<void> {
      db.exec('BEGIN');
      try {
        await body();
        db.exec('COMMIT');
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // A failed rollback must not replace the error that caused it.
        }
        throw error;
      }
    },
  };
}

let connection: Promise<Database> | null = null;

/**
 * Opens once and reuses the handle. A failed open is deliberately not cached:
 * keeping the rejected promise meant one bad migration poisoned every later
 * call with the same opaque error and only a restart could retry it.
 */
export function getDatabase(): Promise<Database> {
  if (!connection) {
    connection = open().catch((error: unknown) => {
      connection = null;
      throw error;
    });
  }
  return connection;
}

async function open(): Promise<Database> {
  mkdirSync(DATA_DIR, { recursive: true });

  const raw = new DatabaseSync(DATABASE_PATH);
  // Both are per connection, not per file. Foreign keys are OFF by default in
  // SQLite, which silently turns every REFERENCES clause into a comment.
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = ON;');

  const db = wrap(raw);
  await migrate(raw, db);
  return db;
}

function loadMigrations(): { name: string; sql: string }[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8') }));
}

async function migrate(raw: DatabaseSync, db: Database): Promise<void> {
  const migrations = loadMigrations();
  const applied = (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;

  if (applied >= migrations.length) {
    await verifySchema(db, applied);
    return;
  }

  console.log(`[db] schema at ${applied}, code expects ${migrations.length}`);

  // SQLite cannot alter a CHECK, so a migration that changes one must rebuild
  // the table: create, copy, drop, rename. Foreign keys have to be off for
  // that, and the pragma is a no-op inside a transaction, so it is set here.
  raw.exec('PRAGMA foreign_keys = OFF;');
  try {
    for (let index = applied; index < migrations.length; index += 1) {
      const { name, sql } = migrations[index];
      try {
        await db.transaction(async () => {
          await db.exec(sql);
        });
        console.log(`[db] applied ${name}`);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        // The migration number is the only thing that makes a bare "no such
        // column" or "syntax error" findable.
        throw new Error(`Migration ${name} failed, database left at version ${applied}: ${reason}`);
      }
    }

    const violations = await db.all('PRAGMA foreign_key_check');
    if (violations.length > 0) {
      throw new Error(`Migration left ${violations.length} foreign key violations.`);
    }
  } finally {
    raw.exec('PRAGMA foreign_keys = ON;');
  }

  const after = (await db.first<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  await verifySchema(db, after);
}

/**
 * What the code cannot run without, checked against what the file really has.
 *
 * `PRAGMA user_version` is a number a migration writes about itself, so it can
 * claim a version the schema never reached - which is exactly what happened on
 * a real device, and cost two wrong diagnoses before anyone thought to ask the
 * table instead of the number. See docs/lessons.md.
 */
const REQUIRED_COLUMNS: Record<string, readonly string[]> = {
  entries: ['uid', 'entry_date', 'status', 'processing_status', 'suggested_titles'],
  events: ['amount', 'amount_direction', 'expense_category', 'currency', 'event_date'],
};

async function verifySchema(db: Database, version: number): Promise<void> {
  for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
    const columns = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
    const present = new Set(columns.map((column) => column.name));
    const missing = required.filter((column) => !present.has(column));
    if (missing.length > 0) {
      // Note what this does NOT say. The index is derived, so the repair is to
      // rebuild it - never to delete anything a person wrote.
      throw new Error(
        `The index says version ${version} but ${table} is missing ${missing.join(', ')}. ` +
          `Your entries are untouched: they are files in diary/. ` +
          `Delete the .data/ folder and reload to rebuild the index from them.`,
      );
    }
  }
}
