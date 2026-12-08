-- Nyabagam — migration 001
--
-- One consolidated schema rather than the eleven migrations its predecessor
-- accumulated. There is no existing database to carry forward, so every fix
-- those eleven made is simply true from the start here. What they taught is
-- in docs/lessons.md; the notes below mark the places that knowledge changed
-- the shape of a table.
--
-- Two pragmas must be set on EVERY connection, not here:
--     PRAGMA journal_mode = WAL;
--     PRAGMA foreign_keys = ON;
-- SQLite ships with foreign keys OFF, so without the second every REFERENCES
-- clause below is a comment.
--
-- CHECK constraints in CREATE TABLE are safe. It is CHECK in ALTER TABLE that
-- silently failed to apply on a device while its own version stamp committed
-- (lesson 5) - so a later migration that needs to change one must rebuild the
-- table rather than alter it.

-- ---------------------------------------------------------------------------
-- entries
-- ---------------------------------------------------------------------------
-- Two identifiers, on purpose.
--
--   id   an ordinary integer rowid. Local to this database. FTS5 external
--        content tables require an INTEGER rowid, and every join here uses it.
--   uid  the portable identity, time-derived ('20260917-0830'), written into
--        the entry's file and stable across machines.
--
-- Autoincrement ids alone would collide: two machines working offline both
-- mint id 5 and the next pull cannot reconcile them. A uid never collides and
-- sorts chronologically, which the integer never had to do.

CREATE TABLE entries (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    uid               TEXT    NOT NULL UNIQUE,

    -- LOCAL calendar date, YYYY-MM-DD, stored directly. Never derived from a
    -- UTC timestamp: that rolls an 11pm entry into tomorrow. Fixed width and
    -- zero padded, so comparing the strings compares the dates.
    -- No UNIQUE: multiple entries per day are allowed and always were.
    entry_date        TEXT    NOT NULL,

    raw_text          TEXT    NOT NULL,
    cleaned_text      TEXT,
    title             TEXT,
    summary           TEXT,

    -- Does the entry exist, versus what the model is doing to it. Two
    -- different questions that must never be conflated.
    status            TEXT    NOT NULL DEFAULT 'saved'
                              CHECK (status IN ('draft', 'saved', 'deleted')),
    processing_status TEXT    NOT NULL DEFAULT 'idle'
                              CHECK (processing_status IN (
                                  'idle', 'queued', 'summarizing',
                                  'ready', 'failed')),
    processing_attempts INTEGER NOT NULL DEFAULT 0,
    processing_error  TEXT,

    -- The titles the model offered. The first is applied immediately so the
    -- writer is never blocked choosing one; the rest wait here for review.
    suggested_titles  TEXT,

    -- Which prompt and which model produced the derived fields, so a change
    -- to either tells you exactly what is stale.
    prompt_version    TEXT,
    extraction_model  TEXT,
    processed_at      TEXT,

    created_at        TEXT    NOT NULL,
    updated_at        TEXT    NOT NULL
);

CREATE INDEX idx_entries_date   ON entries (entry_date DESC);
CREATE INDEX idx_entries_status ON entries (processing_status)
    WHERE processing_status IN ('queued', 'summarizing');

-- ---------------------------------------------------------------------------
-- entities + entity_aliases
-- ---------------------------------------------------------------------------
-- canonical_name is the normalised form. Resolution matches on it, never on
-- `name`, and every surface form the writer used gets an alias row - so
-- "my bike", "the bike" and "Bike" are one entity rather than three.
--
-- UNIQUE on canonical_name ALONE, not on (canonical_name, type). Its
-- predecessor keyed on both, so a model that typed "bike" as `vehicle` once
-- and `object` the next time split one entity into two and quietly returned
-- half the history. The type is a property of the entity, not part of its
-- identity.

CREATE TABLE entities (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    canonical_name TEXT    NOT NULL UNIQUE,
    type           TEXT    NOT NULL
                           CHECK (type IN ('person', 'place', 'vehicle',
                                           'object', 'project',
                                           'organization', 'activity',
                                           'animal')),
    first_seen_at  TEXT    NOT NULL,
    last_seen_at   TEXT    NOT NULL
);

CREATE TABLE entity_aliases (
    entity_id INTEGER NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    alias     TEXT    NOT NULL,
    PRIMARY KEY (entity_id, alias)
);

CREATE INDEX idx_entity_aliases_alias ON entity_aliases (alias);

-- ---------------------------------------------------------------------------
-- events
-- ---------------------------------------------------------------------------
-- The structure that makes deterministic answers possible.
--
-- Time is three columns because precision must survive exactly as written:
--     "at 6:40pm"        time_value='18:40', granularity='exact', period=NULL
--     "evening walk"     time_value=NULL,    granularity='period', period='evening'
--     "gave the bike in" time_value=NULL,    granularity='none',   period=NULL
-- The UI shows a clock ONLY when granularity='exact'.

CREATE TABLE events (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id         INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    entity_id        INTEGER REFERENCES entities (id) ON DELETE SET NULL,

    action           TEXT    NOT NULL,
    category         TEXT    NOT NULL DEFAULT 'other'
                             CHECK (category IN ('work', 'family', 'personal',
                                                 'finance', 'health', 'travel',
                                                 'maintenance', 'pets',
                                                 'tasks', 'other')),

    amount           REAL,

    -- Which way the money went. NULL is a real answer: it means the entry
    -- never said, and it is counted in neither total and reported on its own.
    -- Without this column every amount read as spending, so a credited salary
    -- appeared as the largest expense of the month - wrong by twice the
    -- amount. Never guess it to fill a gap (lesson 6).
    amount_direction TEXT    CHECK (amount_direction IS NULL
                                    OR amount_direction IN ('spent', 'received')),

    -- What the money was FOR. `category` answers what the day was about,
    -- which is a different question: petrol and vegetables are both "other"
    -- there, so a spending breakdown built on it says nothing.
    expense_category TEXT,

    -- An amount with no currency is filtered out of every money total, which
    -- made the same row visible on one screen and missing from another with
    -- nothing to explain the gap. Money must carry its unit (lesson 7); the
    -- constraint enforcing that is at the foot of the table, because SQLite
    -- takes table-level constraints only after every column is declared.
    currency         TEXT,

    -- Always set. Where the writer stated no day, this is the entry's own
    -- date, which is the honest reading rather than an invention.
    event_date       TEXT    NOT NULL,
    -- ...and this records which of those two it was, so "on the 14th" is
    -- never confused with "the day I was writing about".
    event_date_stated INTEGER NOT NULL DEFAULT 0
                             CHECK (event_date_stated IN (0, 1)),

    time_value       TEXT,
    time_granularity TEXT    NOT NULL DEFAULT 'none'
                             CHECK (time_granularity IN ('exact', 'period', 'none')),
    period           TEXT    CHECK (period IS NULL OR period IN
                                    ('morning', 'afternoon', 'evening', 'night')),

    -- The span of the entry this was taken from. It is what makes a derived
    -- fact auditable, and it is not optional.
    source_text      TEXT    NOT NULL,
    confidence       REAL,

    -- Set to 1 when a person corrects the machine. Reprocessing replaces only
    -- rows where it is 0, so a correction is never undone.
    is_user_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_user_verified IN (0, 1)),

    created_at       TEXT    NOT NULL,

    -- An amount always carries its unit. This is the schema-level half of
    -- lesson 7: the day view counted amounts with a NULL currency and the
    -- month totals did not, so the same row appeared on one screen and was
    -- missing from the other with nothing to explain the gap.
    CHECK (amount IS NULL OR currency IS NOT NULL)
);

CREATE INDEX idx_events_entry     ON events (entry_id);
CREATE INDEX idx_events_entity    ON events (entity_id, event_date DESC);
CREATE INDEX idx_events_date      ON events (event_date DESC);
CREATE INDEX idx_events_category  ON events (category, event_date DESC);
CREATE INDEX idx_events_direction ON events (amount_direction, event_date DESC);
CREATE INDEX idx_events_expense   ON events (expense_category, event_date DESC);

-- ---------------------------------------------------------------------------
-- tags
-- ---------------------------------------------------------------------------
-- Open vocabulary, no colour. Tags filter; categories colour.

CREATE TABLE tags (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL UNIQUE,
    created_at TEXT    NOT NULL
);

CREATE TABLE entry_tags (
    entry_id INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags (id)    ON DELETE CASCADE,
    PRIMARY KEY (entry_id, tag_id)
);

CREATE INDEX idx_entry_tags_tag ON entry_tags (tag_id);

-- ---------------------------------------------------------------------------
-- embeddings
-- ---------------------------------------------------------------------------
-- vector is a JSON array of floats, compared in JS. At diary scale that is a
-- loop, not a scaling problem, and a vector database would be a second store
-- to keep in sync with the one that already exists.
--
-- model and dimensions are stored so a provider change tells you exactly
-- which vectors are stale - and so a vector from another model is never
-- compared against one from this one, which produces a meaningless number
-- rather than an error.

CREATE TABLE embeddings (
    entry_id   INTEGER PRIMARY KEY REFERENCES entries (id) ON DELETE CASCADE,
    vector     TEXT    NOT NULL,
    model      TEXT    NOT NULL,
    dimensions INTEGER NOT NULL,
    created_at TEXT    NOT NULL
);

-- ---------------------------------------------------------------------------
-- full-text search
-- ---------------------------------------------------------------------------
-- Tier 2: exact words, offline, costs nothing. External-content table - it
-- indexes `entries` rather than duplicating it, which is why `entries.id` has
-- to stay an integer rowid.

CREATE VIRTUAL TABLE entries_fts USING fts5 (
    title,
    raw_text,
    content       = 'entries',
    content_rowid = 'id',
    tokenize      = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER entries_fts_insert AFTER INSERT ON entries BEGIN
    INSERT INTO entries_fts (rowid, title, raw_text)
    VALUES (new.id, new.title, new.raw_text);
END;

CREATE TRIGGER entries_fts_delete AFTER DELETE ON entries BEGIN
    INSERT INTO entries_fts (entries_fts, rowid, title, raw_text)
    VALUES ('delete', old.id, old.title, old.raw_text);
END;

CREATE TRIGGER entries_fts_update AFTER UPDATE ON entries BEGIN
    INSERT INTO entries_fts (entries_fts, rowid, title, raw_text)
    VALUES ('delete', old.id, old.title, old.raw_text);
    INSERT INTO entries_fts (rowid, title, raw_text)
    VALUES (new.id, new.title, new.raw_text);
END;

-- ---------------------------------------------------------------------------
-- processing_log
-- ---------------------------------------------------------------------------
-- One row per attempt that did not produce a summary, with what came back.
-- `entries.processing_error` holds only the last message; this keeps the
-- trail, and it is the only place the reason survives for someone to read.

CREATE TABLE processing_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id   INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    attempt    INTEGER NOT NULL,
    message    TEXT    NOT NULL,
    retryable  INTEGER NOT NULL DEFAULT 1 CHECK (retryable IN (0, 1)),
    created_at TEXT    NOT NULL
);

CREATE INDEX idx_processing_log_created ON processing_log (created_at DESC);

-- ---------------------------------------------------------------------------
-- escalations
-- ---------------------------------------------------------------------------
-- One row per question a retrieval tier could not answer on its own.
--
-- Required by the retrieval design. Tier 1 is meant to grow, and the only
-- honest source of what it is still missing is the questions it actually
-- failed on, in the asker's own words. Stored raw: a normalised version would
-- lose exactly the phrasing that makes the log useful.

CREATE TABLE escalations (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    question    TEXT    NOT NULL,
    -- The tier that ended up answering. 0 means nothing could.
    answered_by INTEGER NOT NULL,
    -- Why the tier below declined. This is what turns the log into a to-do list.
    reason      TEXT    NOT NULL,
    created_at  TEXT    NOT NULL
);

CREATE INDEX idx_escalations_created ON escalations (created_at DESC);

-- ---------------------------------------------------------------------------
-- settings
-- ---------------------------------------------------------------------------
-- Small key/value store. Secrets do NOT live here - the API key is read from
-- the environment on the server and never written to the database.

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

PRAGMA user_version = 1;
