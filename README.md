# Nyabagam

**நியாபகம்** — *memory*.

A private diary that answers questions about itself. Write a paragraph about
your day. It pulls out a title, a summary, tags and the things that actually
happened — what you spent, who you saw, where you went — and lets you ask
questions about your own past, answered from your own words with a link back
to the entry each answer came from.

It runs entirely on your machine. Nothing is hosted, there is no account, and
there is no server holding your diary.

<p align="center">
  <img src="docs/en-diary-promo.webp" width="640" alt="Nyabagam promo: write a paragraph with @mentions, see the day summarised with money spent and people met, browse the month, ask questions answered from your own entries, and keep every entry as a plain Markdown file">
</p>
<p align="center"><sub>Shown with made-up entries.</sub></p>

---

## What it is for

This is a personal temporal knowledge base, not a chatbot. The difference
matters in practice:

- "How much did I spend on petrol last month?" is answered by **SQL counting
  rows**, offline, with no model involved. It cannot invent a number.
- Only questions that genuinely need reading and interpretation reach a model,
  and even then the answer names the entries it was built from.

If it cannot answer honestly, it says so rather than producing something
plausible.

---

## Running it

**Requirements:** Node 22 or newer (for built-in SQLite with FTS5), and a
Gemini API key from Google AI Studio.

```bash
npm install
cp .env.example .env.local     # then put your key in it
npm run dev
```

Open <http://localhost:3000>.

The key lives in `.env.local`, which is gitignored, is read only on the server,
and is never sent to the browser.

### Without a key

Everything except summarising and the two model-backed answer tiers works with
no key at all: writing, reading, the calendar, insights, spending, and keyword
search over your entries. The diary is fully usable offline; the model only
adds the derived layer on top.

---

## Where your writing lives

```
diary/2026-09-17--0830.md     your entries. Plain text. Yours.
diary/.vectors/               search vectors, so a fresh clone needs no API calls
.data/nyabagam.db             an index, rebuilt from the above. Not committed.
```

One file per entry, readable in any text editor in ten years' time. The
database is derived and disposable — delete `.data/` and it rebuilds.

Because the entries are files, **git is the backup and the sync**. Commit
them, push to a private repository, and `git pull` on another machine brings
the diary with it. Two machines editing different entries merge silently; a
correction to one event is a one-line diff.

### Before you push anywhere

A private repository is private from other people, not from the host running
it. If that is not a trade you want, point the remote at a drive or a machine
you control — nothing in the app depends on where the remote is.

And git history is permanent. An entry committed and later deleted is still in
the history, and still in every clone and fork. Decide once, early.

---

## Documentation

| File | What is in it |
| --- | --- |
| `docs/architecture.md` | How it is built, and the rules that are not up for negotiation |
| `docs/lessons.md` | What its predecessor cost to learn. Read before touching migrations or money |

---

## Predecessor

Nyabagam replaces **En Diary**, an Android app with the same idea. The schema,
the four-tier retrieval design and every non-negotiable came across intact.
What changed: screens became pages, the phone became this machine, and the
separate Python gateway disappeared — it existed only because a phone cannot
safely hold an API key, and here nothing needs to.
