'use client';

import { mdiAccount, mdiCameraOutline } from '@mdi/js';
import { useRef, useState } from 'react';

import { clearPersonPicture, savePersonPicture } from '@/app/actions';
import { AvatarCropper } from '@/components/avatar-cropper';
import { Icon } from '@/components/icon';

import styles from './person-picture.module.css';

/**
 * The face you give someone.
 *
 * The same cropper your own picture uses, because the problem is the same one:
 * a photograph is not square and the circle is. Sharing it also means there is
 * one place where a crop can be got wrong rather than two.
 *
 * Nothing is inferred and nothing is fetched. A diary that went looking for a
 * face to match a name would be a diary that had sent the name somewhere.
 */
export function PersonPicture({
  canonical,
  name,
  hasPicture,
}: {
  /** The portable key. The same person is the same string on any machine. */
  canonical: string;
  name: string;
  hasPicture: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);

  const [picture, setPicture] = useState(hasPicture);
  const [pendingFile, setPending] = useState<File | null>(null);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const upload = async (file: File) => {
    setPending(null);
    setBusy(true);

    const form = new FormData();
    form.set('picture', file);
    const result = await savePersonPicture(canonical, form).catch(() => ({
      ok: false as const,
      reason: 'Could not save that picture.',
    }));

    setBusy(false);
    if (!result.ok) {
      setProblem(result.reason);
      return;
    }

    setProblem(null);
    setPicture(true);
    // The URL has to change or the browser redraws the one it already has.
    setVersion((current) => current + 1);
  };

  const remove = async () => {
    setBusy(true);
    await clearPersonPicture(canonical);
    setBusy(false);
    setPicture(false);
    setVersion((current) => current + 1);
  };

  const source = picture
    ? `/api/people/${encodeURIComponent(canonical)}/avatar?v=${version}`
    : null;

  return (
    <div className={styles.picture}>
      <span className={styles.frame}>
        {source ? (
          // Plain <img>: the route 404s until a picture is chosen, and
          // next/image has no way to fall back when it does.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={source} alt={name} className={styles.image} />
        ) : (
          <span className={styles.drawn} aria-hidden="true">
            <Icon path={mdiAccount} size={44} />
          </span>
        )}

        {/* The edit affordance sits on the picture, which is the thing being
            edited - a button elsewhere on the page would need a label saying
            which picture it meant. */}
        <button
          type="button"
          className={styles.edit}
          disabled={busy}
          onClick={() => input.current?.click()}
          aria-label={picture ? `Change ${name}'s picture` : `Add a picture for ${name}`}
          title={picture ? 'Change picture' : 'Add a picture'}>
          <Icon path={mdiCameraOutline} size={16} />
        </button>
      </span>

      <input
        ref={input}
        type="file"
        accept="image/*"
        className={styles.file}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            setProblem(null);
            setPending(file);
          }
          // Cleared, so picking the same file twice in a row still fires.
          event.target.value = '';
        }}
      />

      {pendingFile ? (
        <AvatarCropper
          file={pendingFile}
          onCancel={() => setPending(null)}
          onDone={(cropped) => void upload(cropped)}
        />
      ) : null}

      {problem ? (
        <p className={`caption ${styles.bad}`} role="status">
          {problem}
        </p>
      ) : null}

      {picture && !pendingFile ? (
        <button type="button" className={`caption ${styles.remove}`} disabled={busy} onClick={() => void remove()}>
          {busy ? 'Working…' : 'Remove picture'}
        </button>
      ) : null}
    </div>
  );
}
