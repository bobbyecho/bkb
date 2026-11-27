import { checksumFile } from './probes/evidence.mjs';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
export async function prepareCollectors(fixture, directory, marker) {
  const app = join(fixture.root, 'App.js');
  const metro = join(fixture.root, 'metro.config.js');
  const originalApp = await readFile(app);
  let originalMetro;
  try {
    originalMetro = await readFile(metro);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const base = originalMetro
    ? originalMetro.toString().replace('module.exports =', 'const base =')
    : "const base = require('expo/metro-config').getDefaultConfig(__dirname);";
  await writeFile(
    metro,
    base +
      `
const reporter = require('@bkbdev/core/metro-reporter')({
  root: __dirname, endpoint: 'http://127.0.0.1:${fixture.port}',
  file: ${JSON.stringify(join(directory, 'metro.jsonl'))}
});
const enhance = base.server && base.server.enhanceMiddleware;
module.exports = {...base, server: {...base.server, enhanceMiddleware(middleware, server) {
  return reporter.middleware(enhance ? enhance(middleware, server) : middleware);
}}};
`,
  );
  await writeFile(
    app,
    originalApp.toString() +
      `
if (__DEV__ && typeof global.nativeLoggingHook === 'function') {
  setInterval(() => global.nativeLoggingHook(${JSON.stringify(marker)}, 1), 750);
}
`,
  );
  return async () => {
    await writeFile(app, originalApp);
    if (originalMetro) await writeFile(metro, originalMetro);
    else await unlink(metro);
  };
}

export async function fixtureInputHashes(root) {
  const hashes = {};
  for (const file of [
    'App.js',
    'index.js',
    'metro.config.js',
    'babel.config.js',
    'bkb.config.json',
    'package.json',
    'package-lock.json',
  ]) {
    try {
      hashes[file] = await checksumFile(join(root, file));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  return hashes;
}
