import { notFound } from 'next/navigation';

import { Editor } from '@/components/editor';
import { getEntryByUid } from '@/db/repositories/entries';
import { listPersonNames } from '@/db/repositories/mentions';

export const dynamic = 'force-dynamic';

/**
 * Editing what you wrote.
 *
 * The same editor the entry was written in, given the entry - not a second,
 * differently-behaved screen. It autosaves the same way, writes the same
 * file, and the summary that was made from the old text stays until you ask
 * for it again: rewriting a paragraph is not a request to re-run the model,
 * and silently re-running it would spend a call nobody asked for.
 */
export default async function EditEntryPage({ params }: { params: Promise<{ uid: string }> }) {
  const { uid } = await params;
  const entry = await getEntryByUid(uid);
  if (!entry) notFound();

  const people = await listPersonNames();

  return (
    <Editor
      initialUid={entry.uid}
      initialText={entry.rawText}
      initialDate={entry.entryDate}
      people={people}
    />
  );
}
