# Nyabagam — architecture

**நியாபகம்** — *memory*, the keeping of it.

A private diary that answers questions about itself. You write a paragraph
about your day; it derives a title, a summary, tags and structured events from
that paragraph, and lets you ask questions about your own past — answered from
your own entries, with a link back to the entry each claim came from.

The positioning that settles most design arguments: **this is a personal
temporal knowledge base, not a chatbot.** Retrieval-by-embedding is the
fallback, not the product. Most questions should be answered by SQL over
structured rows, deterministically, offline, with no model involved at all.

It is the successor to **En Diary**, an Android app. The idea, the schema, the
four-tier retrieval design and every non-negotiable below are carried over
intact. What changed is the shell around them: screens became pages, the phone
became this machine, and a whole process disappeared. `docs/lessons.md` records
what that project taught, including the failures — read it before changing the
migration runner or anything that touches money.

---

## Non-negotiables

Violating any of these is a bug, not a preference.

1. **Never invent precision that was not written.** "Evening walk" is
   `time_granularity='period', period='evening'` — never a clock time. The UI
   shows a clock only when granularity is `exact`. The same restraint applies
   to amounts, people, places and dates. An amount whose direction the entry
   never made clear stays `NULL`, counted in neither total and reported on its
   own.
2. **The entry is written to disk before any network call.** A model failure
   must never cost the writing that produced it.
3. **Processing never blocks.** Asking for a summary returns immediately with
   a status the page can show. Nothing is modal on the network.
4. **Never block on choosing a title.** The first suggestion is applied at
   once and stays editable; the rest are kept for later.
5. **Rules before model, at read time.** Answer deterministically whenever
   possible. Never call a model to phrase an answer SQL can phrase itself.
6. **Every answer carries its sources.** Chips linking to the entries the
   answer was built from. No answer without provenance — this is the one rule
   that makes the whole thing trustworthy, and there is no exception to it.
7. **Your files are the source of truth.** `diary/` is the diary. The database
   is a derived index and is disposable. Nothing derived is ever the only copy
   of anything.
8. **Colour never carries meaning alone.** Every coloured dot has a label or
   an icon in the same view; every state is also named in words.
9. **Extracted facts are always editable.** Correcting one sets
   `is_user_verified = 1`, which protects it from being overwritten the next
   time the entry is processed.
10. **No user-facing error ever advises deleting data.** If the index is
    broken, the fix is to rebuild it from `diary/`. See `docs/lessons.md`.

---

## Stack, and why

| Layer | Choice | Why |
| --- | --- | --- |
| App | Next.js (App Router), React, TypeScript | One process serves the pages and the server logic. Routes map onto screens directly. |
| Database | `node:sqlite` (built in) | SQLite 3.53 with **FTS5 compiled in**. No native build step, no dependency, no version drift. |
| Model | `@google/genai`, called server-side | Gemini for extraction, embeddings and synthesis. |
| Validation | `zod` | Model output is parsed and validated before it is allowed near the database. |
| Dates | `date-fns` | |
| Icons | `@mdi/js` | Same icon set the Android app used, as inline SVG. |
| Styling | CSS Modules + custom properties | The design tokens are the system. No utility framework, no second styling system. |
| Tests | `vitest` | |

### Two deliberate removals

**The Python gateway is gone.** En Diary needed it because a phone cannot hold
an API key: the app called a stateless FastAPI service, which held the key and
called Gemini. Here the app *is* the server, running on your machine, so the
key sits in `.env.local` and never leaves it. Removing the gateway removes a
second language, a virtual environment, a second process to start, and the
entire category of "the gateway is unreachable" failures. Its prompts and its
normalisation rules were carried into `src/server/ai/`.

**expo-sqlite is gone, and with it the browser.** The obvious port would have
run SQLite in the browser via WebAssembly. It cannot work: the wasm build
ships without FTS5, without `unicode61`, without `snippet` and without `bm25`,
so migration 001 cannot create `entries_fts` and the database fails to open at
all. Node's SQLite has FTS5, so the database lives on the server side and tier
2 retrieval survives the move intact. This was measured, not assumed.

---

## Where the writing lives

```
diary/2026-09-17--0830.md      the truth. Committed. Human readable.
diary/.vectors/*.json          embeddings, so a fresh clone needs no API calls
.data/nyabagam.db              derived index. GITIGNORED. Rebuilt from diary/.
```

One file per entry. The body is what you wrote; the frontmatter carries
everything derived from it — title, summary, tags, events, the model and
prompt version that produced them.

**The database is never committed.** It is binary, so git cannot merge it: two
machines editing on the same day produce a conflict no one can resolve, and
every save rewrites the whole file into history. Files do merge — a correction
to one event is a one-line diff, and two machines editing different entries
merge silently.

This is the same relationship `entries_fts` already has to `entries`: an index
over content it does not own. Deleting `.data/` loses nothing.

### Identifiers

Entry ids are **time-derived** (`20260917-0830`), not autoincrement integers.
Two machines working offline would both mint id 5 and collide on the next
pull. The id is also sortable, which the integer never had to be.

---

## Data model

The schema lives in `src/db/migrations/*.sql`. Read those rather than
reconstructing the schema from memory.

Each migration stamps its own `PRAGMA user_version` as its final statement, so
the file that defines a version owns its number. The runner reads that number
only to decide where to resume.

Key points, each of which was learned the hard way:

- `entry_date` is a **local** calendar date (`YYYY-MM-DD`), stored as text and
  never derived from a UTC timestamp — that produces off-by-one days for
  anything written late at night. Fixed width and zero padded, so comparing
  the strings is comparing the dates.
- **Multiple entries per day are allowed.** No unique constraint on the date.
- `status` (does this entry exist) and `processing_status` (what the model is
  doing) are separate and must never be conflated.
- Entities resolve through `entity_aliases` before an event is written, so
  "my bike", "the bike" and "Bike" are one entity. Without it, entity
  questions silently return partial history.
- `events.source_text` is required. It is what makes a derived fact auditable.
- `events.amount_direction` is `'spent'`, `'received'`, or `NULL` — see
  `docs/lessons.md`, because getting this wrong reports a salary as spending
  and is wrong by twice the amount.
- `PRAGMA foreign_keys = ON` on every connection. SQLite has them off by
  default, which silently turns every `REFERENCES` clause into a comment.

Categories are a **closed** set of ten, enforced by a CHECK. Tags are open,
model-proposed, and carry no colour.

---

## Processing

Serial: one entry at a time, oldest first.

- **One attempt, then done.** A failure is recorded with its reason and not
  retried automatically. Automatic retries only ever produced a status that
  never moved.
- Events and tags are written **before** the entry is marked ready, so `ready`
  never describes an entry whose structure is half written.
- The first suggested title is applied with `COALESCE(title, ?)`, so a title
  already chosen is never overwritten.
- A hand edit sets `is_user_verified = 1`; reprocessing deletes only rows
  where it is 0.

---

## Retrieval — four tiers, in order

A question climbs only when the tier below it declines.

1. **Parse → SQL → format string.** Match the question against known entity
   names and aliases, tags, categories and date expressions. No network, no
   model, and the answer is a format string over rows SQL counted — so it
   cannot fabricate a number.
2. **FTS5 keyword match → snippets.** Also offline. Reports what matched and
   shows the lines, which is all keyword search actually knows.
3. **Semantic search → synthesis**, with source chips. Entries leave the
   machine at this tier and only this tier.
4. **Model reads the question → SQL.** Only the question leaves; the numbers
   still come from SQL.

The tier-1 parser must **abstain rather than guess**. Three outcomes:
resolved, ambiguous (ask which entity was meant — one tap, never a model
guess), or unresolved (escalate). A confident wrong match is worse than an
escalation.

**Every escalation is logged with the raw question.** That log is the roadmap
for growing tier 1, and it is the only honest record of what tier 1 is still
missing.

---

## Pages

| Route | Was | Notes |
| --- | --- | --- |
| `/` | Home | Streak, counts, recent entries, the way in to writing |
| `/write` | Write screen | Autosaves. Date selectable, capped at today |
| `/timeline` | Timeline | Grouped by month. Carries Sync |
| `/day/[id]` | Day detail | Entry, events, money split, tags |
| `/ask` | Search | A thread, not a single box |
| `/calendar` | Calendar | Month grid, dots coloured by the day's category |
| `/insights` | Insights | Counted by SQL over a date range |
| `/settings` | Settings | Counts, model check, trash, escalations, import/export |

`/day/[id]` takes an **entry id, not a date** — multiple entries per day are
allowed and delete is per entry, so a date-keyed route cannot address them.

Pages never touch SQL. Repositories own queries; pages call repositories.

### Ask is a conversation

One question box answered one question and then discarded it, so following a
thought meant retyping what you had just asked. The thread makes the sequence
visible, which is how the questions actually arrive.

It is not a chatbot. Every answer still comes from the four tiers, still
carries the entries it was built from, and still names the tier that produced
it — "counted from your entries" and "read from the entries shown" are
different kinds of confidence and the reader is entitled to know which one
they are looking at.

---

## A future date is not a diary entry

An entry dated ahead of today is a mistake every time — a mistyped year, a
calendar scrolled too far — and it does not fail quietly: it sits at the top
of every list forever, breaks the streak by leaving a gap that cannot be
filled, and lands in a period that has not happened.

So every path that can set a date refuses one in the future: the picker draws
those days faint and unpressable, the month arrow stops at this month, and the
server clamps whatever it is handed. A day that *already* carries an entry
stays reachable regardless — an entry written before this rule, or restored
from an import, must not be hidden by it.

---

## Tasks — what was built that day

A line beginning `Task:` marks technical work, and it is extracted into its own
table rather than into `events`.

They are a different kind of fact. An event has an entity, often an amount,
sometimes a time; a task has none of those. Filing one as an event would mean a
row where most columns are permanently null, and a category doing work it was
not designed for.

A table rather than a JSON column, because the premise of this app is that
structure makes deterministic answers possible. *"How many things did I ship
last month"* has to be a `COUNT`, not a scan-and-parse.

Three rules the extraction prompt holds to, each testable:

- **The writer's own words.** No paraphrasing, no expanded abbreviations, no
  corrected spelling, no fragment turned into a sentence. Identifiers, file
  names and commands survive exactly - `splash.tsx` stays `splash.tsx`. A
  technical note rewritten into prose has stopped being the note.
- **Only from a `Task:` line.** "Spent the evening debugging" in ordinary
  narration is an event, not a task. Inferring tasks from prose is how the
  field stops meaning anything.
- **Order is preserved.** `position` is a column. A list of the day's work
  reordered by rowid reads as a different day's work.

Most days have no `Task:` line, and an empty list is the normal case rather
than a failure.
