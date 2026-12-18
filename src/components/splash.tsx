'use client';

import { useEffect, useRef, useState } from 'react';

import styles from './splash.module.css';

const SEEN_KEY = 'nyabagam-splash-seen';

/**
 * The opening moment, once per browser session.
 *
 * Once per session rather than once per navigation: a splash that replays
 * every time you open Timeline stops being an opening and becomes an
 * interruption.
 *
 * This decides only WHETHER to mount the overlay. Getting rid of it is the
 * stylesheet's job, and deliberately so - the first version drove the exit
 * from three pieces of React state, and one double-invoked effect was enough
 * to leave the whole diary behind an opaque screen.
 */
export function Splash() {
  // Mounted from an effect rather than on the server: there is no
  // sessionStorage during rendering, and showing the overlay then removing it
  // would flash for everyone who had already seen it this session.
  const [visible, setVisible] = useState(false);

  /**
   * Whether this mount already decided to show it.
   *
   * Strict Mode runs the effect, cleans up, and runs it again. The first pass
   * writes the session flag, so a second pass that simply re-read that flag
   * would conclude the splash had already been seen - by itself, moments ago -
   * and take a different branch. The ref survives between the two passes;
   * sessionStorage cannot tell them apart.
   */
  const decided = useRef(false);

  useEffect(() => {
    if (!decided.current) {
      // The desktop app plays its own opening while the server starts, so a
      // second one here would be the same moment twice.
      if (navigator.userAgent.includes('NyabagamApp')) return;

      let seen = true;
      try {
        seen = sessionStorage.getItem(SEEN_KEY) === '1';
      } catch {
        // Private windows and blocked site data both throw. Treating that as
        // "already seen" skips an animation, which is the harmless direction.
        seen = true;
      }
      if (seen) return;

      try {
        sessionStorage.setItem(SEEN_KEY, '1');
      } catch {
        // Worst case it shows again next time. Not worth failing over.
      }

      decided.current = true;
      setVisible(true);
    }

    // Tidying only. The animation has already hidden it by now; this just
    // takes the element off the page. If this timer never fires, nothing is
    // broken - which is the point of the animation owning the exit.
    const remove = setTimeout(() => setVisible(false), 1600);
    return () => clearTimeout(remove);
  }, []);

  if (!visible) return null;

  return (
    <div
      className={styles.splash}
      // Decorative. The real page is already rendered underneath, and a screen
      // reader should go straight there rather than announce a logo.
      aria-hidden="true">
      <div className={styles.mark}>
        <span className={styles.letter}>நி</span>
        <span className={styles.word}>Nyabagam</span>
      </div>
    </div>
  );
}
