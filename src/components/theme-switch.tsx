'use client';

import { mdiLaptop, mdiWeatherNight, mdiWeatherSunny } from '@mdi/js';
import { useEffect, useState } from 'react';

import { Icon } from '@/components/icon';
import { applyTheme, readTheme, resolveTheme, type Theme } from '@/lib/theme';

import styles from './theme-switch.module.css';

const CHOICES: { value: Theme; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: mdiWeatherSunny },
  { value: 'dark', label: 'Dark', icon: mdiWeatherNight },
  { value: 'system', label: 'System', icon: mdiLaptop },
];

/**
 * Light, dark, or follow the machine.
 *
 * Three buttons rather than a toggle, because a toggle can only say two things
 * and "follow the system" is the third - and it is the one most people want,
 * since it means the diary goes dark in the evening with everything else.
 *
 * The choice is remembered in the browser, not on disk: it is about this
 * screen rather than about the diary, and a preference that travelled with
 * the files would arrive on another machine claiming to know how its screen
 * should look.
 */
export function ThemeSwitch() {
  // `system` until the effect below reads what was actually stored. The server
  // has no way to know, and rendering a guess would light the wrong button for
  // a frame.
  const [theme, setTheme] = useState<Theme>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTheme(readTheme());
    setReady(true);
  }, []);

  // While following the system, the page has to change when the system does -
  // at sunset, or when someone flips the switch in another window.
  useEffect(() => {
    if (theme !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const follow = () => applyTheme('system');
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, [theme]);

  const choose = (next: Theme) => {
    setTheme(next);
    applyTheme(next);
  };

  return (
    <div className={styles.switch} role="radiogroup" aria-label="Theme">
      {CHOICES.map((choice) => {
        const chosen = ready && theme === choice.value;

        return (
          <button
            key={choice.value}
            type="button"
            role="radio"
            aria-checked={chosen}
            className={`${styles.choice} ${chosen ? styles.chosen : ''}`}
            onClick={() => choose(choice.value)}>
            <Icon path={choice.icon} size={16} />
            {choice.label}
          </button>
        );
      })}

      {/* What "system" currently means, so the row is never three words with
          no way to tell which one you are looking at. */}
      {ready && theme === 'system' ? (
        <span className={`caption muted ${styles.note}`}>
          Currently {resolveTheme('system')}
        </span>
      ) : null}
    </div>
  );
}
