import { Editor } from '@/components/editor';
import { listPersonNames } from '@/db/repositories/mentions';
import { reportLoadFailure } from '@/lib/load';

export const dynamic = 'force-dynamic';

export default async function WritePage() {
  // An unreadable index must not stop you writing. The picker is a
  // convenience; the paragraph is the point, and it goes to a file either way.
  let people: string[] = [];
  try {
    people = await listPersonNames();
  } catch (error) {
    reportLoadFailure('write', error);
  }

  return <Editor people={people} />;
}
