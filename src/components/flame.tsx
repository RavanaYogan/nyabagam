/**
 * The flame.
 *
 * Drawn rather than reached for as an emoji: an emoji is a different glyph on
 * every platform and cannot take the accent, so the streak would look like a
 * different app on a different machine. This is one path with the same warm
 * pair the checks and the chart line use.
 *
 * The gradient needs an id, and two flames on one page with the same id would
 * have the second silently take the first one's fill - so the id is a prop.
 */
export function Flame({ size = 64, id = 'flame' }: { size?: number; id?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false">
      <defs>
        <linearGradient id={id} x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor="var(--flame-from)" />
          <stop offset="1" stopColor="var(--flame-to)" />
        </linearGradient>
      </defs>
      {/*
        A flame with a hollow core, like the reference: the inner drop is cut
        out with evenodd rather than painted in the background colour, so it
        stays a hole when the card behind it is not white.
      */}
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M13.6 1.4c-.5-.4-1.2 0-1.2.6 0 2.2-.8 3.9-2.2 5.5-.4-.6-.7-1.2-.8-2 -.1-.6-.8-.8-1.2-.4C6.4 6.7 4.8 9.3 4.8 12.4c0 4.4 3.4 8 7.4 8s7.4-3.6 7.4-8c0-4.6-2.4-8.4-6-11Zm-1.4 16.8c-1.7 0-3.1-1.5-3.1-3.4 0-1.3.6-2.4 1.6-3.4.2.4.5.8.8 1.1.3.3.8.2 1-.2.5-.9.8-1.8.9-2.8 1.2 1.2 2 2.8 2 4.6 0 2.4-1.4 4.1-3.2 4.1Z"
        fill={`url(#${id})`}
      />
    </svg>
  );
}
