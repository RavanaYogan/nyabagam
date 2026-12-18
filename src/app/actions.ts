'use server';

import { revalidatePath } from 'next/cache';

import {
  createEntry,
  deleteEntry,
  getEntryByUid,
  listUids,
  restoreEntry,
  updateEntryDate,
  updateEntryText,
  updateEntryTitle,
} from '@/db/repositories/entries';
import { listEventsForEntry, listStatedWakeups } from '@/db/repositories/events';
import {
  listMentionsForEntry,
  listPersonNames,
  setEntryMentions,
} from '@/db/repositories/mentions';
import { listTasksForEntry } from '@/db/repositories/entry-tasks';
import { listTagsForEntry } from '@/db/repositories/tags';
import { clampToToday, toLocalDate } from '@/lib/date';
import { ask, askWithEntity } from '@/server/search/router';
import type { EntityCandidate } from '@/server/search/parser';
import type { AskResult } from '@/types/answer';
import { removeEntryFile, writeEntryFile } from '@/server/diary';
import { hasApiKey } from '@/server/ai/extract';
import { checkModel, type ModelHealth } from '@/server/ai/health';
import { audioTypeFor, MAX_AUDIO_BYTES, transcribeAudio } from '@/server/ai/transcribe';
import { removePersonPicture, writePersonPicture } from '@/server/people-pictures';
import { removeAvatar, writeAvatar } from '@/server/profile';
import { addTodo, clearDone, removeTodo, toggleTodo, type Todo } from '@/server/todos';
import {
  clearWakeup,
  mergeFromDiary,
  setTarget,
  setWakeup,
  type WakeupLog,
} from '@/server/wakeups';
import { invalidateIndex, rebuildIndex, type IndexOutcome } from '@/server/index-diary';
import { summarizeAll, summarizeEntry, type SummaryOutcome } from '@/server/processing/summarize';
import { newUid } from '@/types/entry';

/**
 * Everything the browser may ask the server to do.
 *
 * Each of these writes the entry's FILE as well as the index, and the file is
 * written last only because it needs the row back. An entry that existed only
 * in `.data/` would be one `rm -rf` from gone, which is the opposite of the
 * arrangement this project is built on.
 */

/** Re-reads the entry and flushes it to disk. The file is the record. */
async function persist(uid: string): Promise<void> {
  const entry = await getEntryByUid(uid);
  if (!entry) return;
  const [events, tags, tasks, mentions] = await Promise.all([
    listEventsForEntry(entry.id),
    listTagsForEntry(entry.id),
    listTasksForEntry(entry.id),
    listMentionsForEntry(entry.id),
  ]);
  writeEntryFile(entry, events, tags, tasks, mentions);
}

export type SaveResult = { uid: string };

export async function saveEntry(input: {
  uid: string | null;
  text: string;
  entryDate: string;
}): Promise<SaveResult | null> {
  const text = input.text.trim();
  if (text.length === 0) return null;

  // A diary is about days that have happened, and this value came from a form.
  // The editor refuses a future date already; this is the line that actually
  // holds, because it is the one a crafted request cannot skip.
  const entryDate = clampToToday(input.entryDate || toLocalDate());

  let uid = input.uid;
  if (uid === null) {
    uid = newUid(new Date(), await listUids());
    await createEntry({ uid, entryDate, rawText: text });
  } else {
    const existing = await getEntryByUid(uid);
    if (!existing) return null;
    await updateEntryText(existing.id, text);
    await updateEntryDate(existing.id, entryDate);
  }

  // Who you named, recorded now rather than when a summary eventually runs.
  // Typing "@Amma" is you saying who this is; it should not wait on a model to
  // agree, and it must still be true if the model is never called at all.
  const saved = await getEntryByUid(uid);
  if (saved) await setEntryMentions(saved.id, text);

  await persist(uid);
  revalidatePath('/');
  revalidatePath('/timeline');
  return { uid };
}

/**
 * Soft delete. The row and the file both survive - the file is rewritten with
 * `status: deleted` rather than removed - so this stays undoable and the
 * writing is still readable in a text editor either way.
 */
export async function trashEntry(uid: string): Promise<void> {
  const entry = await getEntryByUid(uid);
  if (!entry) return;
  await deleteEntry(entry.id);
  await persist(uid);
  revalidatePath('/');
  revalidatePath('/timeline');
  revalidatePath('/settings');
}

export async function untrashEntry(uid: string): Promise<void> {
  const entry = await getEntryByUid(uid);
  if (!entry) return;
  await restoreEntry(entry.id);
  await persist(uid);
  revalidatePath('/');
  revalidatePath('/timeline');
  revalidatePath('/settings');
}

/**
 * Permanent, and the only thing in this app that removes writing. Guarded on
 * the entry already being in the trash, so a stale id can never drop a live
 * one.
 */
export async function purgeEntry(uid: string): Promise<void> {
  const entry = await getEntryByUid(uid);
  if (!entry || entry.status !== 'deleted') return;
  removeEntryFile(uid);
  await rebuildIndex();
  revalidatePath('/settings');
}

/** Rebuilds the index from `diary/`. Safe at any time; touches no writing. */
export async function reindex(): Promise<IndexOutcome> {
  // Pressed because something looks wrong, so it always does the work rather
  // than trusting the fingerprint that may be what is wrong.
  invalidateIndex();
  const outcome = await rebuildIndex();
  revalidatePath('/');
  revalidatePath('/timeline');
  revalidatePath('/settings');
  return outcome;
}

/**
 * Asking the diary.
 *
 * Tier 1 first: the question is parsed into a structured query and answered by
 * SQL, so the number in the answer is a number the database counted and cannot
 * have been invented. Keyword search is the fallback, not the product.
 */
export async function askDiary(question: string): Promise<AskResult> {
  return ask(question);
}

/** The answer to a clarification tap: which of two things with one name. */
export async function askAbout(
  question: string,
  entity: EntityCandidate,
): Promise<AskResult> {
  return askWithEntity(question, entity);
}

/**
 * Summarising: the one action that sends an entry anywhere.
 *
 * Never awaited by a save. The writing is on disk before this is offered, so a
 * model that is slow, busy or absent costs the entry nothing.
 */
export async function summarize(uid: string): Promise<SummaryOutcome> {
  const outcome = await summarizeEntry(uid);
  revalidatePath('/');
  revalidatePath('/timeline');
  revalidatePath(`/day/${uid}`);
  return outcome;
}

/**
 * A voice recording, as words for the entry.
 *
 * Returns the text and nothing else. The editor puts it into the entry and
 * saves it like typing, so the transcript lives in the diary file and is part
 * of what Summarize reads - the recording itself is not kept.
 */
export async function transcribeVoiceNote(
  form: FormData,
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  const file = form.get('audio');
  if (!(file instanceof File) || file.size === 0) return { ok: false, reason: 'No recording chosen.' };
  if (!hasApiKey()) {
    return { ok: false, reason: 'No GEMINI_API_KEY set, so there is nothing to transcribe with.' };
  }

  const mimeType = audioTypeFor(file.name, file.type);
  if (!mimeType) {
    return { ok: false, reason: 'That file type cannot be transcribed. Use MP3, M4A, WAV, OGG, OPUS, AAC or FLAC.' };
  }
  if (file.size > MAX_AUDIO_BYTES) {
    return { ok: false, reason: 'That recording is too long. Split it into parts under 200 MB.' };
  }

  try {
    const text = await transcribeAudio(Buffer.from(await file.arrayBuffer()), mimeType);
    if (text.length === 0) return { ok: false, reason: 'No speech was found in that recording.' };
    return { ok: true, text };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not transcribe that recording.' };
  }
}

/**
 * Whether the model can do the job right now.
 *
 * Costs a real request, so it only ever runs from a press. See
 * `src/server/ai/health.ts` for why it is not a ping.
 */
export async function checkAi(): Promise<ModelHealth> {
  return checkModel();
}

/**
 * Your profile picture.
 *
 * The file is checked here rather than trusted: what a browser reports as the
 * type of a picked file is a claim, and the one thing this must not do is
 * write something the avatar route will later hand back as an image.
 */
export async function saveAvatar(form: FormData): Promise<{ ok: true } | { ok: false; reason: string }> {
  const file = form.get('picture');
  if (!(file instanceof File) || file.size === 0) return { ok: false, reason: 'No picture chosen.' };

  try {
    writeAvatar(Buffer.from(await file.arrayBuffer()), file.type);
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not save that picture.' };
  }

  revalidatePath('/settings');
  return { ok: true };
}

/** Back to your initial. Removes the file; nothing else is touched. */
export async function clearAvatar(): Promise<void> {
  removeAvatar();
  revalidatePath('/settings');
}

/**
 * The to-do list.
 *
 * Each of these returns the whole list rather than nothing, so the card draws
 * what is on disk instead of what it hoped would be. The list is a file in
 * `profile/`; none of this touches `diary/` or the index.
 */
export async function addTask(text: string): Promise<Todo[]> {
  const todos = addTodo(text);
  revalidatePath('/');
  return todos;
}

export async function toggleTask(id: string): Promise<Todo[]> {
  const todos = toggleTodo(id);
  revalidatePath('/');
  return todos;
}

export async function removeTask(id: string): Promise<Todo[]> {
  const todos = removeTodo(id);
  revalidatePath('/');
  return todos;
}

export async function clearFinishedTasks(): Promise<Todo[]> {
  const todos = clearDone();
  revalidatePath('/');
  return todos;
}

/**
 * Renames an entry.
 *
 * The file is rewritten as well as the row, because the file is the record -
 * a title that existed only in `.data/` would vanish the next time the index
 * was rebuilt, which is a thing the app offers to do on a button.
 *
 * Summarising later will not undo this. `applyExtraction` fills the title only
 * when there is none, so a name you chose outlives every re-run of the model.
 */
export async function renameEntry(uid: string, title: string): Promise<{ title: string | null }> {
  const entry = await getEntryByUid(uid);
  if (!entry) return { title: null };

  await updateEntryTitle(entry.id, title);
  await persist(uid);

  revalidatePath('/');
  revalidatePath('/timeline');
  revalidatePath(`/day/${uid}`);

  const updated = await getEntryByUid(uid);
  return { title: updated?.title ?? null };
}

/**
 * The wake-up log.
 *
 * The date is clamped to today for the same reason an entry's is: a habit is
 * a record of days that have happened, and a form can say anything.
 */
export async function logWakeup(date: string, time: string): Promise<WakeupLog> {
  const log = setWakeup(clampToToday(date || toLocalDate()), time);
  revalidatePath('/');
  return log;
}

export async function unlogWakeup(date: string): Promise<WakeupLog> {
  const log = clearWakeup(clampToToday(date || toLocalDate()));
  revalidatePath('/');
  return log;
}

/** The time you are aiming for. Changing it re-reads every day against it. */
export async function setWakeupTarget(time: string): Promise<WakeupLog> {
  const log = setTarget(time);
  revalidatePath('/');
  return log;
}

export type FullSyncOutcome = {
  /** Entries read back off disk into the index. */
  indexed: number;
  /** Rows dropped because their file is gone. */
  pruned: number;
  /** Files on disk that could not be read. Reported, never swallowed. */
  unreadable: number;
  summarized: number;
  attempted: number;
  failed: number;
  /** Days whose wake-up time came out of the writing. */
  wakeups: number;
  firstError: string | null;
};

/**
 * One button for "make everything agree".
 *
 * Three things drift apart, in this order, and each depends on the one before
 * it - which is why this is a sequence and not three buttons:
 *
 *  1. The index. `diary/` is the truth and `.data/` is a reading of it, so
 *     anything edited, added or removed on disk is read back first.
 *  2. The summaries. An entry with no summary has no events, so it is missing
 *     from insights, from the calendar's colours and from anything a question
 *     counts - the diary looks thin while being full.
 *  3. The wake-up log. Events are what carry the hour an entry named, so the
 *     times can only be collected after step 2 has produced them.
 *
 * Nothing here writes to `diary/` beyond what summarising already does, and
 * nothing is destroyed: the index is rebuilt from the files, and a wake-up
 * time you typed by hand outlives every sync.
 */
export async function syncEverything(): Promise<FullSyncOutcome> {
  // Pressed because something looks wrong, so it never trusts the fingerprint
  // that may be the thing that is wrong.
  invalidateIndex();
  const index = await rebuildIndex();

  const summaries = await summarizeAll();

  const stated = await listStatedWakeups();
  const { added } = mergeFromDiary(stated);

  // Every screen reads from one of the three things above, so every screen is
  // told. A sync that left one page showing yesterday would be the bug it was
  // pressed to fix.
  for (const path of ['/', '/timeline', '/calendar', '/insights', '/spend', '/settings', '/storage']) {
    revalidatePath(path);
  }

  return {
    indexed: index.indexed,
    pruned: index.pruned,
    unreadable: index.failed.length,
    summarized: summaries.summarized,
    attempted: summaries.attempted,
    failed: summaries.failed,
    wakeups: added,
    firstError: summaries.firstError ?? index.failed[0]?.reason ?? null,
  };
}

/** Every person already named, for the `@` picker in the editor. */
export async function knownPeople(): Promise<string[]> {
  return listPersonNames();
}

/**
 * A person's picture.
 *
 * Filed under the canonical name the database resolved, not under an id, so
 * the folder of faces still points at the right people on another machine.
 */
export async function savePersonPicture(
  canonical: string,
  form: FormData,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const file = form.get('picture');
  if (!(file instanceof File) || file.size === 0) return { ok: false, reason: 'No picture chosen.' };

  try {
    writePersonPicture(canonical, Buffer.from(await file.arrayBuffer()), file.type);
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'Could not save that picture.',
    };
  }

  revalidatePath('/people');
  return { ok: true };
}

/** Back to the drawn figure. Removes the file; the person is untouched. */
export async function clearPersonPicture(canonical: string): Promise<void> {
  removePersonPicture(canonical);
  revalidatePath('/people');
}
