// Builds packages/sdk/android/bkb-instrument.jar from the Gradle plugin source in
// packages/sdk/android/bkb-network-gradle-plugin: the same source Expo compiles as an included
// build, packaged for React Native CLI apps (bkb-instrument.gradle). The jar is not committed.
// `pnpm build` builds it (skipped when it already matches the source) and `pnpm test:sdk`
// checks the packed archive holds a jar built from the current source.
//
//   node scripts/build-gradle-plugin.mjs            build when missing or stale
//   node scripts/build-gradle-plugin.mjs --check    only verify, exit 1 when it is stale
//
// Needs a JDK (the build uses packages/sdk/android-tests' Gradle wrapper) and, the first time,
// access to Google's and Maven Central's repositories for the Gradle plugin API.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pluginDir = join(root, 'packages/sdk/android/bkb-network-gradle-plugin');
export const jarPath = join(root, 'packages/sdk/android/bkb-instrument.jar');
const workDir = join(root, '.bkb-local/gradle-plugin');

async function listFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(path)));
    else files.push(path);
  }
  return files;
}

// Same recipe as `sourceHash` in the plugin's build.gradle: SHA-256 over every path (relative,
// forward slashes) and content of build.gradle and src/, sorted by path, first 16 hex digits.
export async function sourceHash() {
  const names = [
    'build.gradle',
    ...(await listFiles(join(pluginDir, 'src'))).map((file) =>
      relative(pluginDir, file).split('\\').join('/'),
    ),
  ].sort();
  const digest = createHash('sha256');
  for (const name of names) {
    digest.update(Buffer.from(name, 'utf8'));
    digest.update(Buffer.from([0]));
    digest.update(await readFile(join(pluginDir, name)));
    digest.update(Buffer.from([0]));
  }
  return digest.digest('hex').slice(0, 16);
}

export async function expectedJarVersion() {
  const metadata = JSON.parse(await readFile(join(root, 'packages/sdk/package.json'), 'utf8'));
  return `${metadata.version}+${await sourceHash()}`;
}

// The Implementation-Version in the jar's manifest, or undefined when there is no such jar.
export function jarVersion(jar = jarPath) {
  try {
    const manifest = execFileSync('unzip', ['-p', jar, 'META-INF/MANIFEST.MF'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return /^Implementation-Version: (.+)$/m.exec(manifest)?.[1].trim();
  } catch {
    return undefined;
  }
}

export async function isJarCurrent(jar = jarPath) {
  return jarVersion(jar) === (await expectedJarVersion());
}

export async function buildGradlePlugin() {
  if (await isJarCurrent()) return false;
  await mkdir(workDir, { recursive: true });
  execFileSync(
    join(root, 'packages/sdk/android-tests/gradlew'),
    [
      '-p',
      pluginDir,
      'jar',
      '--project-cache-dir',
      join(workDir, 'cache'),
      `-PbkbBuildDir=${join(workDir, 'build')}`,
      '--console=plain',
      '-q',
    ],
    { stdio: 'inherit' },
  );
  await copyFile(join(workDir, 'build/libs/bkb-instrument.jar'), jarPath);
  if (!(await isJarCurrent())) throw new Error('The built jar does not match the plugin source.');
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    if (!(await isJarCurrent())) {
      console.error('bkb-instrument.jar is missing or older than its source. Run: pnpm build');
      process.exit(1);
    }
    console.log('bkb-instrument.jar matches the plugin source.');
  } else {
    const built = await buildGradlePlugin();
    console.log(built ? 'Built bkb-instrument.jar.' : 'bkb-instrument.jar is up to date.');
  }
}
