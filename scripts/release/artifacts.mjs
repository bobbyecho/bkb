import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { artifactNames } from './mac-package.mjs';
import { PUBLISHED, checksumLines, tarballName } from './publish.mjs';
import { must } from './ports.mjs';

/** @param {string} file */
async function sha256(file) {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
}

/**
 * Everything a release attaches to GitHub: the DMGs, the five npm tarballs (the same files that
 * are published) and their checksums. The tarballs are packed after the app because packaging
 * clears the output folder.
 * @param {{ root: string, version: string, unsigned: boolean, say: (text: string) => void }} input
 * @returns {Promise<{ files: string[], directory: string }>}
 */
export async function buildArtifacts({ root, version, unsigned, say }) {
  const directory = join(root, '.bkb-local/release', version);
  say('Building the apps (this takes several minutes)...\n');
  must('pnpm', ['build'], { cwd: root, inherit: true });
  must(
    'node',
    [
      'scripts/package-mac.mjs',
      '--skip-build',
      '--version',
      version,
      ...(unsigned ? ['--unsigned'] : []),
    ],
    {
      cwd: root,
      inherit: true,
    },
  );
  for (const { dir } of PUBLISHED)
    must('pnpm', ['--dir', dir, 'pack', '--pack-destination', directory], { cwd: root });
  const names = [
    ...artifactNames(version),
    ...PUBLISHED.map(({ name }) => tarballName(name, version)),
  ];
  const entries = [];
  for (const name of names) entries.push({ name, hash: await sha256(join(directory, name)) });
  const sums = join(directory, 'SHA256SUMS.txt');
  await writeFile(sums, checksumLines(entries));
  return { files: [...names.map((name) => join(directory, name)), sums], directory };
}
