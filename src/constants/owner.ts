/**
 * Whose diary this is.
 *
 * One constant rather than a string in each screen: the greeting, the avatar
 * and the encouragement on the streak card all say the same name, and three
 * copies of it is three chances for them to disagree.
 */
export const OWNER = 'Ravana Yogan';

/** The letter in the avatar. */
export const OWNER_INITIAL = OWNER.charAt(0).toUpperCase();

/** What the app calls you when it speaks to you. */
export const OWNER_FIRST_NAME = OWNER.split(' ')[0];

/**
 * Your own picture, in the navigation bar.
 *
 * A route rather than a file in `public/`: that directory is copied once when
 * the app is built, so a picture saved after the build is never served. The
 * route reads from `profile/` on every request, and 404s until you choose
 * one - which is what the bar's fallback to your initial is for. Settings is
 * where it is chosen.
 */
export const OWNER_AVATAR = '/api/avatar';

/**
 * Fired on `window` when the picture is changed.
 *
 * The navigation bar is in the layout and does not re-mount when Settings
 * saves, so it is told rather than left to find out. A re-render would not do
 * it on its own: the bar remembers that the image failed once, and that
 * memory is exactly what has just stopped being true.
 */
export const AVATAR_CHANGED = 'nyabagam:avatar-changed';
