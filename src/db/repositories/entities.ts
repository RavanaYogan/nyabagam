import 'server-only';

import { getDatabase } from '@/db/database';
import type { EntityType } from '@/db/repositories/events';

/**
 * Resolving a name to the thing it refers to.
 *
 * "my bike", "the bike" and "Bike" are one object. Without alias resolution
 * every phrasing became its own entity row and every entity question silently
 * returned part of the history - which is the worst kind of wrong, because the
 * answer looks complete.
 */

/** Lowercase, strip possessives and articles, singularise the easy cases. */
export function canonicalise(name: string): string {
  let value = name.trim().toLowerCase();
  /*
   * The `@` is punctuation, not part of anybody's name.
   *
   * Writing "@Amma" marks a person; it does not name a different one. Without
   * this the model, reading the raw text, extracted "@Amma" verbatim and made
   * a second Amma - two rows that never met, splitting one person's history
   * between them. Leading quotes and brackets go for the same reason.
   */
  value = value.replace(/^[@#"'“‘([{]+/u, '');
  value = value.replace(/[)\]}"'”’.,!?;:]+$/u, '');
  value = value.replace(/^(my|our|the|a|an|his|her|their|its)\s+/, '');
  value = value.replace(/['’]s\b/g, '');
  value = value.replace(/\s+/g, ' ').trim();
  // Only the unambiguous plural. "bus" must not become "bu", and "buses"
  // shares a canonical form with "bus" only via the -es rule below.
  if (/[^s]s$/.test(value)) value = value.slice(0, -1);
  else if (/(ch|sh|x|z|s)es$/.test(value)) value = value.slice(0, -2);
  return value;
}

/**
 * The name with its marker punctuation taken off, and nothing else touched.
 *
 * This is what gets SHOWN, so unlike `canonicalise` it keeps the capitals -
 * "Amma" is a name and "amma" is how it got typed at eleven at night.
 */
export function cleanSurface(name: string): string {
  return name
    .trim()
    .replace(/^[@#"'“‘([{]+/u, '')
    .replace(/[)\]}"'”’.,!?;:]+$/u, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Which of two spellings of one person to show.
 *
 * The first one seen used to win forever, so a person first written "@amma"
 * was labelled "@amma" on every card afterwards however carefully they were
 * written later. Two rules now:
 *
 *  1. Both are cleaned, so the marker never survives whichever one wins. That
 *     alone settles "@Amma" against "amma" - the stored one cleans up to
 *     "Amma", which is the better name and is kept.
 *  2. A name that starts with a capital beats one that does not. People's
 *     names are capitalised; the lowercase version is a typing shortcut.
 *
 * Otherwise what is stored stays, so the label is stable rather than
 * flickering between equally good spellings.
 */
export function preferredName(current: string, incoming: string): string {
  const cleanCurrent = cleanSurface(current);
  const cleanIncoming = cleanSurface(incoming);

  if (cleanIncoming.length === 0) return cleanCurrent || current;
  if (cleanCurrent.length === 0) return cleanIncoming;

  const capitalised = (value: string) => /^\p{Lu}/u.test(value);
  if (capitalised(cleanIncoming) && !capitalised(cleanCurrent)) return cleanIncoming;

  return cleanCurrent;
}

/**
 * The id for this name, creating the entity the first time it is seen.
 *
 * Identity is the canonical name ALONE. Keying on (name, type) meant a model
 * that called the bike a `vehicle` once and an `object` the next time split
 * one thing into two. The type is a property, not part of the identity - so a
 * conflict updates the row rather than forking it.
 */
export async function resolveEntity(name: string, type: EntityType): Promise<number> {
  const db = await getDatabase();
  const canonical = canonicalise(name);
  if (canonical.length === 0) throw new Error(`"${name}" has no canonical form.`);

  const now = new Date().toISOString();

  const existing = await db.first<{ id: number; name: string }>(
    'SELECT id, name FROM entities WHERE canonical_name = ?',
    canonical,
  );

  if (existing) {
    // The label can improve. "@amma" typed in a hurry resolves to the same
    // person as "Amma", and the one worth showing on a card is the second -
    // so the stored name is reconsidered every time rather than being frozen
    // by whichever spelling happened to arrive first.
    const better = preferredName(existing.name, name);
    await db.run(
      'UPDATE entities SET last_seen_at = ?, name = ? WHERE id = ?',
      now,
      better,
      existing.id,
    );
    await rememberAlias(existing.id, name);
    return existing.id;
  }

  const created = await db.run(
    `INSERT INTO entities (name, canonical_name, type, first_seen_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`,
    cleanSurface(name),
    canonical,
    type,
    now,
    now,
  );
  await rememberAlias(created.lastInsertRowId, name);
  return created.lastInsertRowId;
}

/** Every surface form ever written, so tier 1 can match on any of them. */
async function rememberAlias(entityId: number, surface: string): Promise<void> {
  const db = await getDatabase();
  const alias = surface.trim().toLowerCase();
  if (alias.length === 0) return;
  await db.run(
    'INSERT OR IGNORE INTO entity_aliases (entity_id, alias) VALUES (?, ?)',
    entityId,
    alias,
  );
}

export type VocabularyEntity = { id: number; name: string; type: EntityType; aliases: string[] };

/** What tier 1 matches a question against. */
export async function listVocabulary(): Promise<VocabularyEntity[]> {
  const db = await getDatabase();
  const rows = await db.all<{ id: number; name: string; type: EntityType; aliases: string | null }>(
    `SELECT e.id, e.name, e.type,
            (SELECT GROUP_CONCAT(a.alias, CHAR(31)) FROM entity_aliases a WHERE a.entity_id = e.id)
              AS aliases
       FROM entities e
      ORDER BY e.last_seen_at DESC`,
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    // Unit separator, not a comma: an alias may legitimately contain one.
    aliases: row.aliases ? row.aliases.split('') : [],
  }));
}
