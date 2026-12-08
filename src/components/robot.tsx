import styles from './robot.module.css';

/**
 * The face on the assistant button.
 *
 * Drawn as SVG rather than shipped as a GIF: it inherits the theme's colours,
 * stays sharp at any size, costs no request, and the wave is a CSS animation
 * that stops dead under `prefers-reduced-motion` - none of which a looping
 * image can do.
 *
 * The hand waves on hover, the eyes blink on a slow cycle, and the aerial
 * bobs. Everything is keyed off a class on the button so the whole thing is
 * still one silent picture when nothing is pointing at it.
 */
export function Robot({ size = 30 }: { size?: number }) {
  return (
    <svg
      className={styles.robot}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      focusable="false">
      {/* The aerial, bobbing. */}
      <g className={styles.aerial}>
        <line x1="24" y1="9" x2="24" y2="5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="24" cy="3.6" r="2.4" fill="currentColor" />
      </g>

      {/* The head. A rounded square, because a circle reads as a face and a
          face invites being asked how it feels. */}
      <rect
        x="8"
        y="9"
        width="32"
        height="26"
        rx="9"
        fill="currentColor"
        opacity="0.16"
        stroke="currentColor"
        strokeWidth="2.2"
      />

      {/* Eyes. They blink together; a single blinking eye is a wink, which is
          a different thing to say. */}
      <g className={styles.eyes}>
        <circle cx="18" cy="21" r="3" fill="currentColor" />
        <circle cx="30" cy="21" r="3" fill="currentColor" />
      </g>

      {/* A small smile, drawn once and not animated - an expression that
          changes on hover would be the app reacting to being looked at. */}
      <path
        d="M19 28.5c1.6 1.6 3.3 2.4 5 2.4s3.4-.8 5-2.4"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* The waving hand, on its own pivot at the wrist. */}
      <g className={styles.hand}>
        <path
          d="M41 30c2.2 0 3.6 1.5 3.6 3.4S43.2 37 41 37"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <circle cx="40" cy="33.5" r="3.4" fill="currentColor" />
      </g>
    </svg>
  );
}
