import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

// Proves the two-touch setup on each fixture's own bundler: a development bundle carries the
// project's BKB configuration (read through BKB_CONFIG here), and neither a release bundle
// nor a Jest-style transform does. Run `pnpm test:sdk` and reinstall the fixtures first so
// they hold the current @bkbdev/core archive.
const TOKEN = 'CORE-CHECK-TOKEN-7f3a';
const fixtures = [
  { name: 'rn-062', expo: false },
  { name: 'rn-070', expo: false },
  { name: 'expo-058', expo: true },
];

function nodeFor(root) {
  const file = ['.nvmrc', '.node-version']
    .map((name) => join(root, name))
    .find((path) => existsSync(path));
  const wanted = file ? readFileSync(file, 'utf8').trim().replace(/^v/, '') : '';
  const base = join(homedir(), '.nvm/versions/node');
  const match =
    wanted && readdirSync(base).find((name) => name.replace(/^v/, '').startsWith(wanted));
  return match ? join(base, match, 'bin/node') : process.execPath;
}

function bundle(fixture, root, entry, output, dev, env) {
  const cli = fixture.expo
    ? [join(root, 'node_modules/expo/bin/cli'), 'export:embed']
    : [join(root, 'node_modules/react-native/cli.js'), 'bundle'];
  execFileSync(
    nodeFor(root),
    [
      ...cli,
      '--platform',
      'android',
      '--dev',
      String(dev),
      '--entry-file',
      entry,
      '--bundle-output',
      output,
      '--reset-cache',
    ],
    { cwd: root, env: { ...process.env, ...env }, stdio: 'pipe', timeout: 240000 },
  );
  return readFileSync(output, 'utf8');
}

function checkJest(root) {
  const babel = createRequire(join(root, 'package.json'))('@babel/core');
  const file = join(root, 'node_modules/@bkbdev/core/dist/register.cjs');
  const result = babel.transformSync(readFileSync(file, 'utf8'), {
    filename: file,
    configFile: false,
    babelrc: false,
    caller: { name: 'babel-jest' },
    envName: 'test',
    plugins: [[resolve(root, 'node_modules/@bkbdev/core/babel.cjs'), { projectRoot: root }]],
  });
  assert(!result.code.includes('__BKB_REGISTRATION__ ='), 'Jest transform kept a registration');
  assert(!result.code.includes(TOKEN));
  assert(/typeof null|== null|!== "undefined"/.test(result.code) || result.code.includes('null'));
}

async function checkFixture(fixture, directory) {
  const root = resolve('fixtures', fixture.name);
  // Metro only resolves files under the project root, so the temporary file lives there.
  const config = join(root, 'bkb-core-check.config.json');
  const entry = join(root, 'bkb-core-check-entry.js');
  await writeFile(config, JSON.stringify({ enabled: true, token: TOKEN }));
  await writeFile(entry, "import '@bkbdev/core/register';\nexport default 1;\n");
  try {
    const out = (name) => join(directory, `${fixture.name}-${name}.js`);
    const dev = bundle(fixture, root, 'bkb-core-check-entry.js', out('dev'), true, {
      BKB_CONFIG: config,
    });
    assert(dev.includes(TOKEN), `${fixture.name}: dev bundle lacks the configuration`);
    assert(!dev.includes('__BKB_REGISTRATION__'), `${fixture.name}: marker left in dev bundle`);
    assert(/["'] Assets["']/.test(dev), `${fixture.name}: dev bundle lacks the asset registry`);
    const release = bundle(fixture, root, 'bkb-core-check-entry.js', out('release'), false, {
      BKB_CONFIG: config,
    });
    assert(!release.includes(TOKEN), `${fixture.name}: release bundle contains the token`);
    const missing = bundle(fixture, root, 'bkb-core-check-entry.js', out('missing'), true, {
      BKB_CONFIG: join(root, 'bkb-core-check-absent.json'),
    });
    assert(!missing.includes(TOKEN), `${fixture.name}: a missing file still produced a token`);
    checkJest(root);
  } finally {
    await rm(entry, { force: true });
    await rm(config, { force: true });
  }
}

const directory = await mkdtemp(join(tmpdir(), 'bkb-core-check-'));
try {
  for (const fixture of fixtures) {
    await checkFixture(fixture, directory);
    console.log(
      `${fixture.name}: dev bundle configured, release and Jest clean, missing file builds`,
    );
  }
  console.log('Core setup check passed on all three fixtures.');
} finally {
  await rm(directory, { recursive: true, force: true });
}
