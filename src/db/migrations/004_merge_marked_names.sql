-- Nyabagam — migration 004
--
-- One person, however they were written.
--
-- `canonical_name` is identity, and it used to keep the `@` that marks a
-- mention. So the model, reading "@Amma" in the raw text, extracted it
-- verbatim and resolved it to a DIFFERENT row from the "Amma" it had found the
-- week before: two people, one life, each holding half the history - and every
-- count about either of them quietly wrong, in the way that looks complete.
--
-- `canonicalise()` now strips that punctuation, which fixes every name from
-- here on. This migration is for the rows already split. It cannot live in the
-- application code: entities are NOT rebuilt from `diary/` the way events and
-- mentions are, so a bad row survives every reindex until something deletes
-- it on purpose.
--
-- The survivor of each pair is the lowest id, which is the one that was there
-- first and therefore the one most rows already point at.

-- Everything that references an entity is repointed before anything is
-- deleted, in one transaction, so there is no moment where an event points at
-- a row that is no longer there. The migration runner wraps this file in a
-- transaction already.

CREATE TEMPORARY TABLE merge_map AS
WITH cleaned AS (
    SELECT
        id,
        -- The same stripping `canonicalise()` does: leading markers and
        -- trailing sentence punctuation.
        TRIM(
            LTRIM(canonical_name, '@#"''([{'),
            ')]}"''.,!?;:'
        ) AS stripped
    FROM entities
)
SELECT
    c.id        AS loser,
    MIN(k.id)   AS winner
FROM cleaned c
JOIN cleaned k ON k.stripped = c.stripped
GROUP BY c.id
HAVING MIN(k.id) <> c.id;

-- Events and mentions follow the survivor.
UPDATE events
   SET entity_id = (SELECT winner FROM merge_map WHERE loser = events.entity_id)
 WHERE entity_id IN (SELECT loser FROM merge_map);

-- Mentions are keyed (entry_id, entity_id), so an entry that named both
-- spellings would collide. The duplicate is dropped first: naming one person
-- twice in one entry is one person in one entry.
DELETE FROM entry_mentions
 WHERE entity_id IN (SELECT loser FROM merge_map)
   AND EXISTS (
       SELECT 1 FROM entry_mentions kept
        WHERE kept.entry_id = entry_mentions.entry_id
          AND kept.entity_id = (SELECT winner FROM merge_map WHERE loser = entry_mentions.entity_id)
   );

UPDATE entry_mentions
   SET entity_id = (SELECT winner FROM merge_map WHERE loser = entry_mentions.entity_id)
 WHERE entity_id IN (SELECT loser FROM merge_map);

-- Every spelling either row ever saw is kept, on the survivor: that is what
-- tier 1 matches questions against, and losing one would make a question
-- phrased the old way stop finding the person.
DELETE FROM entity_aliases
 WHERE entity_id IN (SELECT loser FROM merge_map)
   AND EXISTS (
       SELECT 1 FROM entity_aliases kept
        WHERE kept.alias = entity_aliases.alias
          AND kept.entity_id = (SELECT winner FROM merge_map WHERE loser = entity_aliases.entity_id)
   );

UPDATE entity_aliases
   SET entity_id = (SELECT winner FROM merge_map WHERE loser = entity_aliases.entity_id)
 WHERE entity_id IN (SELECT loser FROM merge_map);

DELETE FROM entities WHERE id IN (SELECT loser FROM merge_map);

DROP TABLE merge_map;

-- Now the survivors: the canonical form loses its markers, and so does the
-- name anyone sees.
UPDATE entities
   SET canonical_name = TRIM(LTRIM(canonical_name, '@#"''([{'), ')]}"''.,!?;:'),
       name = TRIM(LTRIM(name, '@#"''([{'), ')]}"''.,!?;:')
 WHERE canonical_name <> TRIM(LTRIM(canonical_name, '@#"''([{'), ')]}"''.,!?;:')
    OR name <> TRIM(LTRIM(name, '@#"''([{'), ')]}"''.,!?;:');

PRAGMA user_version = 4;
