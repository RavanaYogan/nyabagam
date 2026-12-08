/**
 * The app's icons, unchanged.
 *
 * MaterialCommunityIcons on the phone and @mdi/js here are the same icon set,
 * so every name already written into `CATEGORY_META` and the tab bar keeps
 * meaning what it meant. Rendered as inline SVG rather than a font: it
 * inherits `currentColor`, so an icon is never a different colour from the
 * label sitting next to it.
 */
export function Icon({
  path,
  size = 22,
  title,
}: {
  path: string;
  size?: number;
  /** Given only when the icon stands alone; otherwise the text beside it names it. */
  title?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      focusable="false">
      {title ? <title>{title}</title> : null}
      <path d={path} />
    </svg>
  );
}
