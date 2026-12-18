import path from 'node:path';

/**
 * The folder your diary lives in.
 *
 * `diary/`, `profile/` and `.data/` are all found under this. Normally it is
 * the project folder, which is where `npm run dev` is started from. The
 * desktop app sets NYABAGAM_HOME, because its server runs from inside the
 * installed app while your writing stays where it has always been - the app
 * is installed next to the diary, not around it.
 *
 * Deliberately not used for `src/db/migrations`: those belong to the code
 * that is running, so they come from the app, not from the diary folder.
 */
export const HOME = process.env.NYABAGAM_HOME?.trim() || process.cwd();

export function inHome(...parts: string[]): string {
  // The comment keeps the build from treating this as a read of the whole
  // project: the folder is only known when the server starts.
  return path.join(/* turbopackIgnore: true */ HOME, ...parts);
}
