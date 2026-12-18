'use client';

import {
  mdiCalendarTextOutline,
  mdiChevronDown,
  mdiCogOutline,
  mdiDatabaseOutline,
  mdiHomeOutline,
  mdiMagnify,
  mdiPlus,
} from '@mdi/js';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/icon';
import { AVATAR_CHANGED, OWNER, OWNER_AVATAR, OWNER_INITIAL } from '@/constants/owner';

import styles from './tab-bar.module.css';

const TABS = [
  { href: '/', label: 'Home', icon: mdiHomeOutline },
  { href: '/timeline', label: 'Timeline', icon: mdiCalendarTextOutline },
  { href: '/write', label: 'Write', icon: mdiPlus },
  { href: '/ask', label: 'Ask', icon: mdiMagnify },
  { href: '/settings', label: 'Settings', icon: mdiCogOutline },
  { href: '/storage', label: 'Storage', icon: mdiDatabaseOutline },
] as const;

/** `/` would otherwise match every route. */
function isActive(href: string, pathname: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}

export function TabBar() {
  const pathname = usePathname();
  // A picture that fails to load must fall back to the initial rather than to
  // a broken-image glyph, so the corner always says whose diary this is.
  const [pictureFailed, setPictureFailed] = useState(false);
  // Bumped when Settings saves a new one. The bar lives in the layout and
  // never re-mounts, so without this it would keep showing the old picture -
  // or keep showing the initial after the first one is chosen.
  const [pictureVersion, setPictureVersion] = useState(0);

  useEffect(() => {
    const changed = () => {
      setPictureFailed(false);
      setPictureVersion((current) => current + 1);
    };
    window.addEventListener(AVATAR_CHANGED, changed);
    return () => window.removeEventListener(AVATAR_CHANGED, changed);
  }, []);

  const listRef = useRef<HTMLUListElement>(null);
  // The filled pill used to belong to Write. It belongs to wherever you are:
  // one pill that travels, so switching pages is a movement you can follow
  // rather than a highlight blinking out in one place and in again in another.
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null);

  // Layout effect, not effect: measuring after paint shows the pill in the old
  // place for a frame and then jumps it.
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const measure = () => {
      const current = list.querySelector<HTMLElement>('[data-active="true"]');
      if (!current) {
        setPill(null);
        return;
      }
      setPill({ x: current.offsetLeft, width: current.offsetWidth });
    };

    measure();

    // Fonts landing, a label hiding at a breakpoint, the row scrolling - each
    // moves the target under a pill that has already been placed.
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    // The links, not every child: the pill is a child too, and watching a
    // thing in order to move it is how a loop starts.
    for (const link of list.querySelectorAll('a')) observer.observe(link);
    return () => observer.disconnect();
  }, [pathname]);

  // Placed before it may travel, so the first paint on a page does not slide
  // the pill in from the left edge.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (pill) setReady(true);
  }, [pill]);

  return (
    <header className={styles.bar}>
      {/* Shown only inside the Windows app, where this bar is the window's
          title bar and Windows has no menu bar to show. The app opens its
          menu (File, Edit, View, Help) under it when it is clicked. */}
      <button type="button" className={styles.brand} data-app-menu aria-label="Nyabagam menu">
        <span className={styles.brandMark} aria-hidden="true">
          நி
        </span>
        <span className={styles.brandName} aria-hidden="true">
          Nyabagam
        </span>
        <Icon path={mdiChevronDown} size={16} />
      </button>
      <nav className={styles.inner} aria-label="Main">
        <ul className={styles.list} ref={listRef}>
          {/* An li rather than a bare span: it lives inside the list so it
              scrolls with it on a narrow screen, and a ul takes list items. */}
          {pill ? (
            <li
              className={`${styles.pill} ${ready ? styles.pillMoves : ''}`}
              style={{ transform: `translateX(${pill.x}px)`, width: `${pill.width}px` }}
              aria-hidden="true"
            />
          ) : null}

          {TABS.map((tab) => {
            const active = isActive(tab.href, pathname);

            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  className={`${styles.tab} ${active ? styles.active : ''}`}
                  data-active={active}
                  // The current page is announced as well as tinted, so it is
                  // never colour alone that says where you are.
                  aria-current={active ? 'page' : undefined}>
                  <Icon path={tab.icon} size={20} />
                  <span className={styles.labelText}>{tab.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>

        {/* Goes to Settings, where the picture is set. Until one is chosen it
            is your initial, which on a single-user app is all an avatar has
            to say. */}
        <Link href="/settings" className={styles.avatar} title={`${OWNER} — profile picture`}>
          {pictureFailed ? (
            <span aria-hidden="true">{OWNER_INITIAL}</span>
          ) : (
            // Plain <img>: the route 404s until a picture is chosen, and
            // next/image has no way to fall back when it does.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={pictureVersion === 0 ? OWNER_AVATAR : `${OWNER_AVATAR}?v=${pictureVersion}`}
              alt=""
              className={styles.avatarImage}
              onError={() => setPictureFailed(true)}
            />
          )}
          <span className={styles.srOnly}>Profile picture</span>
        </Link>
      </nav>
    </header>
  );
}
