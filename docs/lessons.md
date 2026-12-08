# Lessons

What En Diary cost to learn. Each of these is a real failure on a real device
with real writing in it, not a hypothetical. They are written down because the
reasoning that produced each bug was reasonable at the time, and will be
reasonable again.

---

## 1. Never tell someone to clear their data

A schema check failed and the error it raised ended with *"Clear the app's
data to rebuild it."* The phone was the only copy. There was no import path
yet. The advice would have destroyed the diary permanently — and the schema
problem it was reacting to was entirely recoverable.

The entries turned out to be intact the whole time. They were unreachable
because the database refused to open, which from outside the app looks exactly
like an empty diary.

**Rules that came out of it:**

- No user-facing error may ever advise deleting, clearing or resetting data.
  When an index is broken the fix is to rebuild the index.
- A read failure must never render as an empty state. "Nothing written yet"
  and "I could not read your entries" are the same picture, and the second one
  is terrifying when it is wrong. Every list distinguishes them explicitly.
- Derived data is disposable; written data is not. Keep the boundary sharp
  enough that any destructive operation can only ever be on the derived side.

---

## 2. A friendly error message threw away the diagnosis

The failure handler replaced any `no such column` message with a reassuring
sentence. That sentence discarded *which column* and *which migration*, which
was the only information that could locate the bug. Two rounds of guessing
followed, both wrong.

**Append context to an error. Never replace the error.**

---

## 3. The version stamp can lie

`PRAGMA user_version` is a number a migration writes *about itself*. On a real
device, migration 006's stamp committed while its `ALTER TABLE` did not. The
database then claimed version 6 with no such column, and every later migration
failed against it — forever, because as far as the stamp was concerned 006 had
already run. No migration could fix it: SQL has no `ADD COLUMN IF NOT EXISTS`,
and the only guard available was the number that was wrong.

**The fix is to check the table, not the number.** A repair pass reads
`PRAGMA table_info` before the migration loop and adds anything genuinely
missing. It is idempotent and does nothing on a healthy database.

Two corollaries, both learned by breaking them:

- Repair only from the version that adds the column onward. Adding it early
  makes the migration that adds it fail with `duplicate column name`, which
  broke every screen at once — a database that cannot finish opening has no
  working queries at all.
- Treat `duplicate column name` as survivable in the runner: stamp and carry
  on. Anything else is fatal, because the schema is then not what the
  migration expected and continuing would build on a guess.

---

## 4. One migration file, one schema change

A migration file is handed to the driver as one batch, and the batch is
prepared against the schema *as it stands before it runs*. A statement that
names a column an earlier statement in the same file creates fails at prepare
time and rolls the whole migration back — including its version stamp — so it
retries and fails identically on every launch.

**Adding a column and using it means two files.** The `ALTER TABLE` alone,
then the index and the backfill.

---

## 5. A CHECK constraint that silently did not apply

The first version of the `amount_direction` migration carried
`CHECK (amount_direction IN ('spent','received'))`. That is the constraint
that did not survive on the device while its own version stamp committed.

Where a constraint has proven unreliable, enforce the values in code on every
path that writes them, and leave the column plain. **A constraint that
silently does not apply is worth less than one the code actually holds to.**

---

## 6. Money has a direction, and guessing it is worse than not knowing

`amount` carried no direction, so every number in an entry was counted as
spending. "Salary credited 30000" and "spent 760 on the bus" produced identical
rows. A month in which the writer was *paid* was reported as their most
expensive.

The fix was a direction column. The near-miss was the backfill: the obvious
move is to stamp every existing amount `'spent'`, since that is how they had
all been displayed. Running that would have reported over ten thousand rupees
of spending on a day the writer was paid — reintroducing the exact bug the
column existed to fix, via the migration meant to fix it.

**Old amounts kept `NULL`, which is what they honestly are: nobody ever asked
which way they went.** `NULL` is counted in neither total, reported on its
own, and correctable by hand.

When a later migration did guess from the words, the traps were real:

- `"gave 1000 to Amma"` is money **out**. Only `"gave me"` is money in — match
  the two words together, never `gave` alone.
- `"paid the credit card bill"` is money **out**. Match `credited`, never
  `credit`.
- `"returned"` was dropped entirely: `"returned 500 to Ravi"` and `"the shop
  returned 500"` go opposite ways and the word cannot tell them apart.

And classify incoming money **first**, before any spending pattern sees it —
otherwise "got a refund of 300 from Amazon" matches the shopping pattern on
the word *Amazon* and files a refund as a purchase.

---

## 7. Two filters that disagreed about the same row

The day view counted amounts with a `NULL` currency; the month totals required
`currency = 'INR'`. The same amount appeared on one screen and was missing
from the other, with nothing to explain the gap.

**A rule about what counts belongs in one place.** If two queries answer the
same question they must share the predicate, not restate it.

---

## 8. Dates the model was never told how to format

The extraction prompt asked for `event_date` "when the writer stated a
different day" and never said in what format. The model returned what the
writer wrote: `"today"`, `"12th"`, `"last Sunday"`. Every insight query filters
`event_date BETWEEN ? AND ?`, so those rows matched no range that exists and
were counted nowhere. They were not lost — only invisible, which is worse,
because nothing said so.

**Validate the shape of every field coming back from a model, at the boundary,
before it reaches the database.** This is why `zod` is a dependency.

---

## 9. "Is the quota gone?" — no, and the logs said so

A gateway returning 502 while the API key worked fine looked like exhausted
quota. The traceback said `503 UNAVAILABLE ... high demand`. Different
problem, different fix: the model was busy, not the key spent.

**Read the actual error before theorising about it.** Twice in this project a
diagnosis was offered from reasoning rather than from logs, and both were
wrong; the logs settled it in a minute.

---

## 10. Verify against a real database, not against reasoning

Replaying migrations and queries against an in-memory SQLite caught several
real bugs before they shipped. It also *missed* one — the batch-preparation
difference above — because the test driver prepares statements one at a time
and the device driver did not.

**A test that does not use the same driver is evidence, not proof.** Where the
two can differ, say so.

---

## 11. Feature interactions are where the bugs actually live

Allowing an entry's date to be changed was correct. It was also the thing that
made a hardcoded "the diary started on this date" constant wrong, because an
entry could now be filed before it.

**When adding a way to set a value, find every place that assumed its old
range.**

---

## 12. Fan out the guard to every door

"Only past dates" is not one rule in one component. It is the picker, the
month arrow, the calendar long-press, and the server that takes the value from
the form. A rule enforced at one of four doors is not a rule.

The server check is the one that actually holds, because it is the only one a
crafted request cannot skip. The UI guards exist so the rule is *visible* — a
day you cannot pick must look different from one you can, or the tap just
seems broken.

---

## 13. A model that answers "hello" is not a model that answers your request

Extraction started failing on `gemini-3.6-flash` with `503 UNAVAILABLE ...
high demand`, three attempts in a row. The obvious reading was that the model
was down, so the obvious check was a trivial prompt against it — which came
back **3/3 in about two seconds**.

Both facts were true at once. The health check sends a sentence. Extraction
sends a thousand-word system instruction plus a structured-output schema, and
that request was being shed while the small one sailed through. **Availability
tracks the weight of the request, not the name of the model.**

Measured across four models with the same trivial prompt:

```
gemini-3.6-flash           3/3 ok   avg 2080ms
gemini-flash-latest        2/3 ok   avg 3594ms   503
gemini-flash-lite-latest   3/3 ok   avg  881ms
gemini-2.5-flash-lite      0/3      404 — retired for new keys
```

`gemini-flash-lite-latest` then ran the real extraction in 3.5s, correctly, on
the first try. It is the default for that reason and no other — chosen on
measurement, not on tier. It is one environment variable; move back when the
flash tier frees up.

Two things follow:

- **Probe with the request you actually send.** A health check that does not
  resemble the real call can report green while every real call fails.
- **Retry, but only inside the press.** Three immediate attempts with backoff,
  because a 503 is usually transient. Never on a schedule and never unattended:
  the predecessor allowed no retries at all, for the good reason that a phone
  retrying in the background spends requests nobody asked it to.
