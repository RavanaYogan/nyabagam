/**
 * Light, dark, or whatever the machine is doing.
 *
 * Shared by the switch and by the script that runs before the first paint, so
 * there is one spelling of the storage key and one rule for what "system"
 * resolves to. Two copies of that is how a page ends up remembering a choice
 * it then fails to apply.
 */

export type Theme = 'light' | 'dark' | 'system';

/** What actually gets written on `<html>`. `system` is never stored there. */
export type ResolvedTheme = 'light' | 'dark';

export const THEME_KEY = 'nyabagam:theme';

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** The system's preference right now, for resolving `system`. */
export function systemTheme(): ResolvedTheme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  return theme === 'system' ? systemTheme() : theme;
}

/** Reads the remembered choice. Storage can throw, and a theme is not worth it. */
export function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    return isTheme(stored) ? stored : 'system';
  } catch {
    return 'system';
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = resolveTheme(theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // The page is already the right colour. Failing to remember it for next
    // time is not worth an error anyone has to see.
  }
}

/**
 * The script that runs before anything is painted.
 *
 * Inlined into the document head, so the attribute is on `<html>` before the
 * first pixel. Without it a dark page is drawn white and then repainted, which
 * is the flash every themed site has to answer for.
 *
 * Written as a string because it has to be there ahead of React, and kept next
 * to the functions it mirrors so the two cannot drift.
 */
export const THEME_SCRIPT = `(function(){try{
var stored=localStorage.getItem('${THEME_KEY}');
var theme=(stored==='light'||stored==='dark')?stored:
(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
document.documentElement.dataset.theme=theme;
}catch(e){document.documentElement.dataset.theme='light';}})();`;
