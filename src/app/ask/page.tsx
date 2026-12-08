import { AskChat } from '@/components/ask-chat';

export const dynamic = 'force-dynamic';

/**
 * `?q=` is how the rest of the app asks a question on your behalf - the People
 * card sends one from a name. It is a starting point, not a saved state: the
 * thread that follows is yours, and the URL stops mattering after the first
 * answer.
 */
export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const { q } = await searchParams;
  return <AskChat initialQuestion={q?.trim() || undefined} />;
}
