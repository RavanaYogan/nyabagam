-- Nyabagam — migration 003
--
-- People you named on purpose.
--
-- `events` already links an entry to an entity, but only after the model has
-- read it - so a person is in the diary for as long as it takes a summary to
-- run, and not before. Writing "@Amma" is a different act from that: it is the
-- writer saying who this is, at the moment of writing, with no model involved
-- and nothing to wait for.
--
-- It is also the only claim about a person that cannot be wrong. An extracted
-- event is an inference; a mention is a fact about the text. They are counted
-- together on the People card because both mean "this person was in my day",
-- but they are stored apart because only one of them can be re-derived without
-- a model - which is what keeps `.data/` rebuildable from `diary/` alone.
--
-- surface is what was actually typed, before aliases collapsed it. "@amma" and
-- "@Amma" resolve to one entity, and this column is how the original spelling
-- survives that.

CREATE TABLE entry_mentions (
    entry_id  INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    entity_id INTEGER NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    surface   TEXT    NOT NULL,
    -- One row per person per entry. Naming someone three times in a paragraph
    -- is one person in one day, not three.
    PRIMARY KEY (entry_id, entity_id)
);

CREATE INDEX idx_entry_mentions_entity ON entry_mentions (entity_id);

PRAGMA user_version = 3;
