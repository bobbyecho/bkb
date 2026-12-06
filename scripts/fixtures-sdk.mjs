import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { readVersion } from './release/version-sync.mjs';

// Refreshes the packed SDK in every fixture. The fixtures are npm projects outside the pnpm
// workspace (Node 14, 16 and 22; npm 6 has no workspaces and Metro on RN 0.62 and 0.70 does not
// follow symlinks), so they install packed archives. The archive version only changes at a
// release, so a plain `npm install` keeps the old copy: this script builds, packs, removes the
// lockfile integrity of the @bkbdev archives and reinstalls with `npm ci` under each fixture's
// own Node.
const artifacts = resolve('.bkb-local/artifacts');
// Each fixture's lockfile is version 3, which npm 6 (Node 14's own) cannot read; RN 0.62's
// install therefore runs npm 8, which still supports Node 14.
const fixtures = [
  ['rn-062', ['npx', '-p', 'npm@8.19.4', 'npm']],
  ['rn-070', ['npm']],
  ['expo-058', ['npm']],
];
const version = await readVersion();
const packages = [
  ['packages/sdk', `bkbdev-core-${version}.tgz`, '@bkbdev/core'],
  ['packages/plugins/renders', `bkbdev-plugin-renders-${version}.tgz`, '@bkbdev/plugin-renders'],
  ['packages/plugins/zustand', `bkbdev-plugin-zustand-${version}.tgz`, '@bkbdev/plugin-zustand'],
  [
    'packages/plugins/react-query',
    `bkbdev-plugin-react-query-${version}.tgz`,
    '@bkbdev/plugin-react-query',
  ],
  ['packages/plugins/sqlite', `bkbdev-plugin-sqlite-${version}.tgz`, '@bkbdev/plugin-sqlite'],
];

function run(command, args, options = {}) {
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

async function packAll() {
  await mkdir(artifacts, { recursive: true });
  run('pnpm', ['build'], { stdio: 'inherit' });
  for (const [directory] of packages)
    run('pnpm', ['--dir', directory, 'pack', '--pack-destination', artifacts]);
}

async function digest(file) {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex')
    .slice(0, 12);
}

// Points the lockfile at the new archive: only the integrity of the @bkbdev entries changes. (npm 6
// cannot read lockfileVersion 3 and would rewrite the whole file, so it never writes the lock.)
async function updateLock(root, wanted) {
  const path = join(root, 'package-lock.json');
  const lock = JSON.parse(await readFile(path, 'utf8'));
  const integrity = {};
  for (const [, file] of wanted)
    integrity[file] =
      'sha512-' +
      createHash('sha512')
        .update(await readFile(join(artifacts, file)))
        .digest('base64');
  const visit = (entries) => {
    for (const entry of Object.values(entries ?? {})) {
      const target = entry.resolved ?? entry.version;
      const file = Object.keys(integrity).find((name) => String(target).endsWith(name));
      if (file) entry.integrity = integrity[file];
      if (entry.dependencies && !entry.resolved) visit(entry.dependencies);
    }
  };
  visit(lock.packages);
  visit(lock.dependencies);
  await writeFile(path, JSON.stringify(lock, null, 2) + '\n');
}

async function refresh([fixture, [npm, ...npmArguments]]) {
  const root = resolve('fixtures', fixture);
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const wanted = packages.filter(([, file]) =>
    Object.values(manifest.dependencies ?? {}).some((spec) => String(spec).endsWith(file)),
  );
  const version = (await readFile(join(root, '.nvmrc'), 'utf8')).trim().replace(/^v/, '');
  const bin = join(homedir(), '.nvm/versions/node', 'v' + version, 'bin');
  const env = { ...process.env, PATH: bin + ':' + process.env.PATH };
  await updateLock(root, wanted);
  run(npm, [...npmArguments, 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: root,
    env,
  });
  for (const [, file, name] of wanted) {
    const installed = JSON.parse(
      await readFile(join(root, 'node_modules', name, 'package.json'), 'utf8'),
    );
    console.log(
      `${fixture} (node ${version}): ${installed.name}@${installed.version} from archive ${await digest(join(artifacts, file))}`,
    );
  }
}

await packAll();
for (const fixture of fixtures) await refresh(fixture);
