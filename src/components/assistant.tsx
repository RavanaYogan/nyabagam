'use client';

import { mdiClose, mdiOpenInNew } from '@mdi/js';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

import { AskChat } from '@/components/ask-chat';
import { Icon } from '@/components/icon';
import { Robot } from '@/components/robot';

import styles from './assistant.module.css';

/**
 * Asking, from anywhere.
 *
 * The questions arrive while you are looking at something else - on the
 * calendar, halfway down the timeline - and walking to another screen to ask
 * them meant losing the thing that prompted the question. So the diary is
 * reachable from every page and answers in place.
 *
 * It is not a second Ask: the panel runs the same component the page does, so
 * there is one thread implementation and one set of rules about what counts as
 * an answer. The page is still there for a long sitting, and the panel links
 * to it rather than pretending to replace it.
 */
export function Assistant() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  // Escape closes it, the way it closes everything else that floats.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Asking on the Ask page would be two of the same thing on one screen, and
  // the writing screen is the one place nothing should be hovering over.
  if (pathname.startsWith('/ask') || pathname.startsWith('/write')) return null;

  return (
    <>
      {open ? (
        <div className={styles.panel} role="dialog" aria-label="Ask your diary">
          <header className={styles.head}>
            <span className={styles.face} aria-hidden="true">
              <Robot size={26} />
            </span>

            <span className={styles.who}>
              <span className={styles.name}>Ask your diary</span>
              <span className="caption muted">Answers come from what you wrote</span>
            </span>

            <Link href="/ask" className={styles.expand} title="Open the full page">
              <Icon path={mdiOpenInNew} size={16} />
            </Link>
            <button
              type="button"
              className={styles.close}
              onClick={() => setOpen(false)}
              aria-label="Close">
              <Icon path={mdiClose} size={18} />
            </button>
          </header>

          <div className={styles.body}>
            <AskChat compact />
          </div>
        </div>
      ) : null}

      <button
        type="button"
        // `wave` is the plain class the robot's own stylesheet watches for.
        className={`wave ${styles.button} ${open ? styles.buttonOpen : ''}`}
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-label={open ? 'Close the assistant' : 'Ask your diary'}>
        {open ? <Icon path={mdiClose} size={24} /> : <Robot size={30} />}
      </button>
    </>
  );
}
