import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// The built CLI (one CommonJS file) runs on the oldest Node it supports. On a copy of each
// fixture, without its own pairing file: `bkb init` writes the config, a second run changes
// nothing, a dry run changes nothing, and with the BKB lines taken out of the entry and the Babel
// config it puts back exactly what the fixture has. Set BKB_CLI_NODE to another Node 14 binary.
const node = process.env.BKB_CLI_NODE ?? join(homedir(), '.nvm/versions/node/v14.21.3/bin/node');
const cli = resolve('packages/cli/dist/bkb.cjs');
const directory = await mkdtemp(join(tmpdir(), 'bkb-cli14-'));
assert(
  execFileSync(node, ['--version']).toString().startsWith('v14.'),
  'BKB_CLI_NODE is not Node 14',
);

function init(root, ...flags) {
  // `init` also asks BKB to add the project: into this folder, never the real app's data.
  const env = { ...process.env, BKB_DATA_DIR: join(directory, 'bkb-data') };
  const output = execFileSync(node, [cli, 'init', root, '--json', ...flags], { env }).toString();
  return JSON.parse(output);
}

async function checkFixture(name) {
  const root = join(directory, name);
  await cp(resolve('fixtures', name), root, {
    recursive: true,
    filter: (path) =>
      !/\/(node_modules|android|ios|\.bkb-local)(\/|$)/.test(path) &&
      !path.endsWith('bkb.config.json'),
  });
  const entry = await readFile(join(root, 'index.js'), 'utf8');
  const babel = await readFile(join(root, 'babel.config.js'), 'utf8');
  const first = init(root, '--yes');
  assert(first.changedFiles.includes('bkb.config.json'), `${name}: the config was not written`);
  const second = init(root, '--yes');
  assert.deepEqual(second.changedFiles, [], `${name}: a second run changed ${second.changedFiles}`);
  assert.deepEqual(init(root, '--yes', '--dry-run').changedFiles, []);
  // Without the BKB lines, init puts back what the fixture itself has.
  await writeFile(join(root, 'index.js'), entry.replace(/^.*@bkbdev\/core\/register.*\n/m, ''));
  await writeFile(join(root, 'babel.config.js'), babel.replace(/\s*'@bkbdev\/core\/babel',?/, ''));
  const dry = init(root, '--yes', '--dry-run');
  assert(dry.changedFiles.length, `${name}: a dry run did not see the missing lines`);
  assert.notEqual(await readFile(join(root, 'index.js'), 'utf8'), entry);
  init(root, '--yes');
  assert.equal(await readFile(join(root, 'index.js'), 'utf8'), entry, `${name}: entry differs`);
  assert((await readFile(join(root, 'babel.config.js'), 'utf8')).includes('@bkbdev/core/babel'));
  console.log(`${name}: init, repeat, dry run and restore passed.`);
}

try {
  for (const name of ['rn-062', 'rn-070', 'expo-058']) await checkFixture(name);
  console.log('CLI on Node 14 passed for all three fixtures.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
