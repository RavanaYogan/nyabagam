/**
 * The order faces are shown in.
 *
 * Whoever has a picture comes first. A grid of identical drawn figures is read
 * by its labels, one name at a time; a grid with real faces at the front is
 * read by looking, which is the whole reason for having faces at all.
 *
 * Within each group the order it was given survives - that is the count the
 * database sorted by, and re-sorting it here would quietly replace "who comes
 * up most" with "who happens to have a photograph".
 */
export function picturedFirst<T>(
  people: readonly T[],
  hasPicture: (person: T) => boolean,
): T[] {
  const withFace: T[] = [];
  const without: T[] = [];

  for (const person of people) {
    if (hasPicture(person)) withFace.push(person);
    else without.push(person);
  }

  return [...withFace, ...without];
}
