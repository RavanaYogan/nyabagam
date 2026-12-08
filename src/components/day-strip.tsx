'use client';

import { useEffect, useRef } from 'react';

import styles from './day-strip.module.css';

/**
 * A run of days that scrolls sideways, opened at today.
 *
 * Today is the right-hand end, because a streak reads left to right the way
 * the days happened. Landing at the left would show a month ago and leave the
 * one day you came to look at off the edge of the card, so the scroll is set
 * before the browser paints rather than animated afterwards.
 *
 * Shared by both streak cards so the two never disagree about which end is
 * the present.
 */
export function DayStrip({ label, children }: { label: string; children: React.ReactNode }) {
  const strip = useRef<HTMLDivElement>(null);

  // On mount only. Re-running it whenever the contents change would drag the
  // strip back to today every time something on the card was edited, which is
  // the app taking the scrollbar out of your hand.
  useEffect(() => {
    const element = strip.current;
    if (!element) return;
    element.scrollLeft = element.scrollWidth;
  }, []);

  return (
    <div
      ref={strip}
      className={styles.strip}
      // Focusable and labelled: a region that scrolls has to be reachable by
      // keyboard, or the days off the edge are unreachable without a mouse.
      tabIndex={0}
      role="group"
      aria-label={label}>
      {children}
    </div>
  );
}
