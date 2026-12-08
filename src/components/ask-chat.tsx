'use client';

import { mdiArrowUp, mdiBookOpenPageVariantOutline } from '@mdi/js';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';

import { askDiary } from '@/app/actions';
import { oneLine } from '@/lib/answer';
import { Icon } from '@/components/icon';
import { formatDayMonth } from '@/lib/date';
import type { AskResult } from '@/types/answer';

import styles from './ask-chat.module.css';

/**
 * Asking, as a conversation.
 *
 * A single box answered one question and discarded it, so following a thought
 * meant retyping what you had just asked. The thread makes the sequence
 * visible, which is how the questions actually arrive: one leads to the next.
 *
 * It is not a chatbot. Every answer comes from the retrieval tiers, carries
 * the entries it was built from, and names the tier that produced it. When
 * nothing matches it says so rather than producing something agreeable.
 */

type Turn =
  | { role: 'question'; key: string; text: string }
  | { role: 'answer'; key: string; result: AskResult };

/**
 * Shaped like tier 1, on purpose.
 *
 * The first set were bare keywords, which is the shape of a search box and
 * teaches exactly the wrong thing: typing "petrol" skips straight past the
 * tier that can actually count, down to keyword matching. A question with a
 * period and a subject in it is the one that gets answered from SQL.
 */
const STARTERS = [
  'How much did I spend this month?',
  'When did I last see Amma?',
  'How many times does the bike come up?',
  'What did I write about work last week?',
];

const TIER_NOTE: Record<number, string> = {
  1: 'Counted from your entries',
  2: 'Matched on the words you wrote',
  3: 'Read from the entries shown',
  4: 'Counted from your entries',
};

export function AskChat({
  initialQuestion,
  compact = false,
}: {
  initialQuestion?: string;
  /** Inside the floating panel, where the height is the panel's, not the page's. */
  compact?: boolean;
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, startTransition] = useTransition();
  const endRef = useRef<HTMLDivElement>(null);

  // A question handed over in the URL is asked once, on arrival. The ref is
  // what keeps it to once: an effect that re-runs would ask it again, and in
  // development it would be asked twice before anything was even clicked.
  const asked = useRef(false);
  useEffect(() => {
    if (!initialQuestion || asked.current) return;
    asked.current = true;
    send(initialQuestion);
    // send is recreated each render and depends on nothing that changes here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  // Follow the thread down as it grows, the way a conversation reads.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, pending]);

  const send = (question: string) => {
    const text = question.trim();
    if (text.length === 0 || pending) return;

    const key = `${Date.now()}`;
    setTurns((current) => [...current, { role: 'question', key, text }]);
    setDraft('');

    startTransition(async () => {
      const result = await askDiary(text).catch(
        (error: unknown): AskResult => ({
          kind: 'unanswered',
          reason: error instanceof Error ? error.message : 'Something went wrong.',
        }),
      );
      setTurns((current) => [...current, { role: 'answer', key: `${key}-a`, result }]);
    });
  };

  return (
    <div className={`${styles.chat} ${compact ? styles.compact : ''}`}>
      <div className={styles.thread} role="log" aria-live="polite" aria-label="Answers">
        {turns.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.mark} aria-hidden="true">
              <Icon path={mdiBookOpenPageVariantOutline} size={26} />
            </span>
            <h1 className={styles.emptyTitle}>Ask your diary</h1>
            <p className="secondary">
              Answers come from what you wrote, and every one shows which entries it came from.
            </p>
            <ul className={styles.starters}>
              {STARTERS.map((starter) => (
                <li key={starter}>
                  <button
                    type="button"
                    className={`box ${styles.starter}`}
                    onClick={() => send(starter)}>
                    {starter}
                    <span className={styles.starterGo} aria-hidden="true">
                      <Icon path={mdiArrowUp} size={16} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          turns.map((turn) =>
            turn.role === 'question' ? (
              <p key={turn.key} className={styles.question}>
                {turn.text}
              </p>
            ) : (
              <Answer key={turn.key} result={turn.result} />
            ),
          )
        )}

        {/* The diary is thinking, on the same side its answers arrive on. */}
        {pending ? (
          <div className={styles.thinkingRow}>
            <span className={styles.avatar} aria-hidden="true">
              <Icon path={mdiBookOpenPageVariantOutline} size={16} />
            </span>
            <p className={`box ${styles.thinking}`} aria-hidden="true">
              <span />
              <span />
              <span />
            </p>
          </div>
        ) : null}

        <div ref={endRef} />
      </div>

      <form
        className={styles.composer}
        onSubmit={(event) => {
          event.preventDefault();
          send(draft);
        }}>
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends, Shift+Enter breaks the line. What the fingers expect.
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              send(draft);
            }
          }}
          rows={1}
          placeholder="Ask about anything you have written"
          aria-label="Your question"
          className={styles.input}
        />
        <button
          type="submit"
          className={styles.send}
          disabled={pending || draft.trim().length === 0}
          aria-label="Ask">
          <Icon path={mdiArrowUp} size={20} />
        </button>
      </form>
    </div>
  );
}

/**
 * One answer, as a message from the diary.
 *
 * The bubble, the mark beside it and the side it sits on are the same for
 * every kind of answer - including the ones that say nothing was found. A
 * failure that looks different from a success invites reading the shape
 * instead of the words.
 */
function Answer({ result }: { result: AskResult }) {
  if (result.kind === 'unanswered') {
    return (
      <Bubble>
        <p className={`${styles.text} secondary`}>{result.reason}</p>
      </Bubble>
    );
  }

  if (result.kind === 'ambiguous') {
    return (
      <Bubble>
        <p className={styles.text}>
          More than one thing is called &ldquo;{result.surface}&rdquo;. Which did you mean?
        </p>
      </Bubble>
    );
  }

  const { answer } = result;

  return (
    <Bubble>
      {/* The answer, and only the answer. What you wrote is underneath as
          something to open - repeating your own paragraph back at you is not
          an answer to a question, it is the question again. */}
      <p className={styles.text}>{oneLine(answer.text)}</p>

      {/* No answer ships without its sources. Each chip is titled, so the list
          reads as "which days this came from" rather than as a row of dates,
          and each one opens the entry so any claim can be checked. */}
      {answer.sources.length > 0 ? (
        <ul className={styles.sources} aria-label="Entries this came from">
          {answer.sources.map((source) => (
            <li key={source.entryUid}>
              <Link href={`/day/${source.entryUid}`} className={`box ${styles.chip}`}>
                <span className={styles.chipDate}>{formatDayMonth(source.entryDate)}</span>
                <span className={styles.chipTitle}>
                  {source.title ?? source.snippet ?? 'Open the entry'}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Which tier answered, in words. Counting and reading are different
          kinds of confidence and the reader is entitled to know which. */}
      <p className={`caption muted ${styles.tier}`}>{TIER_NOTE[answer.tier] ?? ''}</p>
    </Bubble>
  );
}

/** The diary's side of the thread: a mark, then a white bordered message. */
function Bubble({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.answerRow}>
      <span className={styles.avatar} aria-hidden="true">
        <Icon path={mdiBookOpenPageVariantOutline} size={16} />
      </span>
      <div className={`box ${styles.answer}`}>{children}</div>
    </div>
  );
}
