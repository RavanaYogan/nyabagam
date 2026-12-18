/**
 * Copies the server's node_modules into the packaged app.
 *
 * electron-builder leaves out every folder called node_modules when it copies
 * extra resources, which would ship a server that cannot load Next. This runs
 * after the app folder is made and before the installer is built from it.
 */
const { cpSync, existsSync } = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  const from = path.join(__dirname, '..', 'server', 'node_modules');
  const to = path.join(context.appOutDir, 'resources', 'server', 'node_modules');
  if (!existsSync(from)) throw new Error('desktop/server/node_modules is missing. Run npm run prepare-server first.');
  cpSync(from, to, { recursive: true, dereference: true });
  if (!existsSync(path.join(to, 'next', 'package.json'))) throw new Error('Next did not reach the packaged server.');
};
