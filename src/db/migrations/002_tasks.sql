-- Nyabagam — migration 002
--
-- What was actually built on a day.
--
-- The writer marks it with a "Task:" line, and it is a different kind of fact
-- from everything already here. `events` answers "what happened" - things with
-- entities, amounts and times. A task has none of those: it has no money, no
-- place, and often no clock. Filing it as an event would mean a table where
-- half the columns are permanently null and a category doing work it was not
-- designed for.
--
-- A table rather than a JSON column on `entries`, because the whole premise of
-- this app is that structure makes deterministic answers possible. "How many
-- things did I ship last month" has to be a COUNT, not a scan-and-parse.
--
-- position preserves the order they were written in. A list of the day's work
-- reordered by rowid reads as a different day's work.

CREATE TABLE entry_tasks (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    -- The writer's own words. Not paraphrased, not expanded, not corrected:
    -- "fixed the splash race" stays exactly that, because a technical note
    -- rewritten into prose stops being the note.
    text     TEXT    NOT NULL,
    UNIQUE (entry_id, position)
);

CREATE INDEX idx_entry_tasks_entry ON entry_tasks (entry_id);

PRAGMA user_version = 2;
