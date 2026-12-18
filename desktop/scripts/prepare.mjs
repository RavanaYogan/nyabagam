/**
 * Puts the diary's server where the desktop app can package it.
 *
 * Builds the Next app in the project folder, then copies into desktop/server
 * only what the server needs to run: server.js, its package.json, the built
 * .next folder, the traced node_modules, the static files and the database
 * migrations. An allowed list rather than "everything minus the private
 * parts", because the installer is published on GitHub Releases - anything
 * that slips in here is public.
 *
 * Then it checks. If a diary entry, a profile file, the index or an .env file
 * is anywhere in the result, it stops before anything is packaged.
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const desktop = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const project = path.dirname(desktop);
const standalone = path.join(project, '.next', 'standalone');
const out = path.join(desktop, 'server');

console.log('Building the diary server...');
execSync('npm run build', { cwd: project, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' } });

if (!existsSync(path.join(standalone, 'server.js'))) {
  throw new Error('The build did not produce .next/standalone/server.js.');
}

rmSync(out, { recursive: true, force: true });

const copy = (from, to) => cpSync(from, to, { recursive: true, dereference: true });
copy(path.join(standalone, 'server.js'), path.join(out, 'server.js'));
copy(path.join(standalone, 'package.json'), path.join(out, 'package.json'));
copy(path.join(standalone, '.next'), path.join(out, '.next'));
copy(path.join(standalone, 'node_modules'), path.join(out, 'node_modules'));
copy(path.join(project, '.next', 'static'), path.join(out, '.next', 'static'));
copy(path.join(project, 'src', 'db', 'migrations'), path.join(out, 'src', 'db', 'migrations'));

/** Names that must never be in a published installer. */
const FORBIDDEN_DIRS = new Set(['diary', 'profile', '.data']);
const isForbiddenFile = (name) => name.startsWith('.env') || /\.db(-wal|-shm)?$/.test(name);

const problems = [];
const walk = (dir, insideModules) => {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    const relative = path.relative(out, full);
    if (statSync(full).isDirectory()) {
      // A package is allowed a folder called "profile"; the diary's are only
      // ever outside node_modules.
      if (!insideModules && FORBIDDEN_DIRS.has(name)) problems.push(relative);
      walk(full, insideModules || name === 'node_modules');
    } else if (isForbiddenFile(name)) {
      problems.push(relative);
    }
  }
};
walk(out, false);

if (problems.length > 0) {
  rmSync(out, { recursive: true, force: true });
  throw new Error(`Private files reached the server copy, so nothing was packaged:\n  ${problems.join('\n  ')}`);
}

console.log(`Server ready in ${path.relative(project, out)} - no diary, profile, index or .env files in it.`);
