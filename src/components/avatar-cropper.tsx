'use client';

import { useEffect, useRef, useState } from 'react';

import styles from './avatar-cropper.module.css';

/** What the cropped picture is saved as. Plenty for a 38-pixel avatar. */
const OUTPUT = 512;

/**
 * Choosing which part of a picture is the picture.
 *
 * A photograph is almost never square and the avatar always is, so something
 * has to decide what gets cut. Doing it here rather than with `object-fit`
 * means the choice is made once, by you, and what is stored is what you saw -
 * rather than the browser centring the crop again differently in every place
 * the picture is drawn.
 *
 * The maths is one number and two offsets: `scale` maps image pixels to
 * viewport pixels, and the offset is where the image's top-left corner sits.
 * The output canvas is the same relationship at 512 pixels.
 */
export function AvatarCropper({
  file,
  onCancel,
  onDone,
}: {
  file: File;
  onCancel: () => void;
  onDone: (cropped: File) => void;
}) {
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [viewport, setViewport] = useState(0);
  const [scale, setScale] = useState(1);
  const [minScale, setMinScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);

  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  /*
   * Read as a data URL rather than an object URL.
   *
   * An object URL is a live handle that has to be revoked, and revoking it is
   * what broke this: an effect cleanup ran between the handle being made and
   * the picture finishing loading, so the image ended up pointing at a URL
   * that no longer existed and the cropper showed an empty square. A data URL
   * owns its bytes and cannot be pulled out from under the element.
   */
  useEffect(() => {
    let live = true;
    const reader = new FileReader();

    reader.onload = () => {
      if (!live) return;
      const image = new Image();
      image.onload = () => {
        if (live) setSource(image);
      };
      image.onerror = () => {
        if (live) setFailed(true);
      };
      image.src = String(reader.result);
    };
    reader.onerror = () => {
      if (live) setFailed(true);
    };
    reader.readAsDataURL(file);

    return () => {
      live = false;
    };
  }, [file]);

  // The frame is sized by CSS, so its pixel size is measured rather than
  // assumed - it is different on a phone and after a window resize.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;

    const measure = () => setViewport(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [source]);

  // Start at "cover": the smallest scale where the picture still fills the
  // circle, which is the crop you would have got without asking.
  useEffect(() => {
    if (!source || viewport === 0) return;
    const cover = Math.max(viewport / source.naturalWidth, viewport / source.naturalHeight);
    setMinScale(cover);
    setScale(cover);
    setOffset({
      x: (viewport - source.naturalWidth * cover) / 2,
      y: (viewport - source.naturalHeight * cover) / 2,
    });
  }, [source, viewport]);

  /** No gap, ever: the picture may not be dragged off the edge of the circle. */
  const clamp = (next: { x: number; y: number }, atScale: number) => {
    if (!source) return next;
    const width = source.naturalWidth * atScale;
    const height = source.naturalHeight * atScale;
    return {
      x: Math.min(0, Math.max(viewport - width, next.x)),
      y: Math.min(0, Math.max(viewport - height, next.y)),
    };
  };

  const zoomTo = (next: number) => {
    if (!source) return;
    const value = Math.max(minScale, Math.min(minScale * 4, next));
    // Zoom about the middle of the frame, not the top-left corner, or the
    // picture walks out from under the circle as you zoom.
    const centre = viewport / 2;
    const ratio = value / scale;
    setOffset((current) =>
      clamp(
        { x: centre - (centre - current.x) * ratio, y: centre - (centre - current.y) * ratio },
        value,
      ),
    );
    setScale(value);
  };

  const save = () => {
    if (!source) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const context = canvas.getContext('2d');
    if (!context) return;

    // The same geometry as on screen, scaled up to the output size.
    const factor = OUTPUT / viewport;
    context.drawImage(
      source,
      offset.x * factor,
      offset.y * factor,
      source.naturalWidth * scale * factor,
      source.naturalHeight * scale * factor,
    );

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        // Always a PNG. The source may have been a JPEG, a GIF or a WebP, and
        // one output format means one thing to store and one to serve.
        onDone(new File([blob], 'avatar.png', { type: 'image/png' }));
      },
      'image/png',
    );
  };

  if (failed) {
    return (
      <div className={styles.cropper}>
        <p className={`caption ${styles.bad}`}>That file could not be read as a picture.</p>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Choose another
        </button>
      </div>
    );
  }

  return (
    <div className={styles.cropper}>
      <p className="caption muted">Drag to move, and zoom to fill the circle.</p>

      <div
        ref={frame}
        className={styles.frame}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
        }}
        onPointerMove={(event) => {
          const from = drag.current;
          if (!from) return;
          setOffset(
            clamp(
              { x: from.ox + (event.clientX - from.x), y: from.oy + (event.clientY - from.y) },
              scale,
            ),
          );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
        onWheel={(event) => zoomTo(scale * (event.deltaY < 0 ? 1.08 : 1 / 1.08))}>
        {source ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={source.src}
            alt=""
            draggable={false}
            className={styles.image}
            style={{
              width: source.naturalWidth * scale,
              height: source.naturalHeight * scale,
              transform: `translate(${offset.x}px, ${offset.y}px)`,
            }}
          />
        ) : null}

        {/* The circle is a hole punched in a dimmed overlay, so what is being
            kept and what is being cut are both visible at once. */}
        <span className={styles.mask} aria-hidden="true" />
      </div>

      <label className={styles.zoom}>
        <span className="caption muted">Zoom</span>
        <input
          type="range"
          min={minScale}
          max={minScale * 4}
          step={minScale / 100}
          value={scale}
          onChange={(event) => zoomTo(Number(event.target.value))}
          className={styles.slider}
          aria-label="Zoom"
        />
      </label>

      <div className={styles.buttons}>
        <button type="button" className={styles.use} onClick={save} disabled={!source}>
          Use this picture
        </button>
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
