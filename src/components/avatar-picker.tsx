'use client';

import { mdiCameraOutline } from '@mdi/js';
import { useRef, useState } from 'react';

import { clearAvatar, saveAvatar } from '@/app/actions';
import { AvatarCropper } from '@/components/avatar-cropper';
import { Icon } from '@/components/icon';
import { AVATAR_CHANGED, OWNER, OWNER_INITIAL } from '@/constants/owner';

import styles from './avatar-picker.module.css';

/**
 * Choosing your picture.
 *
 * Picking a file opens the cropper rather than uploading it: a photograph is
 * almost never square and the avatar always is, so the cut is made here, by
 * you, and what is stored is what you saw. Nothing is sent until the crop is
 * accepted, which is what makes picking the wrong file free.
 */
export function AvatarPicker({ hasPicture }: { hasPicture: boolean }) {
  const input = useRef<HTMLInputElement>(null);

  const [preview, setPreview] = useState<string | null>(null);
  const [picture, setPicture] = useState(hasPicture);
  // Changing the query string is what makes the browser fetch the new file
  // rather than redraw the one it already has under the same URL.
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The picture you picked, waiting to be cropped. Nothing is sent until the
  // crop is accepted, so choosing the wrong file costs nothing.
  const [pendingFile, setPending] = useState<File | null>(null);

  const upload = async (file: File) => {
    setProblem(null);
    setPending(null);
    setPreview(URL.createObjectURL(file));
    setBusy(true);

    const form = new FormData();
    form.set('picture', file);
    const result = await saveAvatar(form).catch(() => ({
      ok: false as const,
      reason: 'Could not save that picture.',
    }));

    setBusy(false);
    if (!result.ok) {
      // The preview goes too. Leaving it would show a picture that is not the
      // one saved, which is worse than showing none.
      setPreview(null);
      setProblem(result.reason);
      return;
    }

    setPicture(true);
    setPreview(null);
    window.dispatchEvent(new Event(AVATAR_CHANGED));
    // No refresh: the action revalidates /settings, and this version of Next
    // sends the re-rendered page back in the same response.
    setVersion((current) => current + 1);
  };

  const remove = async () => {
    setBusy(true);
    await clearAvatar();
    setBusy(false);
    setPicture(false);
    setPreview(null);
    window.dispatchEvent(new Event(AVATAR_CHANGED));
    setVersion((current) => current + 1);
  };

  const source = preview ?? (picture ? `/api/avatar?v=${version}` : null);

  return (
    <div className={styles.row}>
      <span className={styles.frame}>
        {source ? (
          // Plain <img>: the source is a blob URL half the time and a route
          // that may 404 the rest, and neither is what next/image is for.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={source} alt={`${OWNER}'s profile picture`} className={styles.image} />
        ) : (
          <span className={styles.initial} aria-hidden="true">
            {OWNER_INITIAL}
          </span>
        )}
      </span>

      <div className={styles.controls}>
        <input
          ref={input}
          type="file"
          // Anything the browser can draw. The crop re-encodes to PNG, so a
          // format this app does not store is still a format it can accept -
          // refusing one it could have converted was the old mistake.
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
        ) : (
          <div className={styles.buttons}>
            <button
              type="button"
              className={styles.pick}
              disabled={busy}
              onClick={() => input.current?.click()}>
              <Icon path={mdiCameraOutline} size={18} />
              {picture ? 'Change picture' : 'Choose a picture'}
            </button>

            {picture ? (
              <button
                type="button"
                className={`box ${styles.remove}`}
                disabled={busy}
                onClick={() => void remove()}>
                Remove
              </button>
            ) : null}
          </div>
        )}

        <p className={`caption ${problem ? styles.bad : 'muted'}`} role="status">
          {problem ??
            (busy
              ? 'Saving…'
              : 'Any picture, any size. You choose the crop after picking one.')}
        </p>
      </div>
    </div>
  );
}
