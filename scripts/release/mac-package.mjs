import { execFileSync, spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { buildUniversalDarwinProcess } from '../build-darwin-process.mjs';
import { checkBundle } from '../check-bundle.mjs';

// Packaging the desktop app for macOS: a staged copy of the runtime bundle, the electron-builder
// configuration, and the checks a signed, notarized app has to pass. Signing and notarization
// need the owner's Apple identity; everything else here runs without it.

export const APP_ID = 'dev.bkb.desktop';
export const PRODUCT_NAME = 'BKB';
// The oldest macOS the app and its helper may require. verifyApp fails when Electron needs more.
export const MINIMUM_MACOS = '13.0';
export const ARCHITECTURES = /** @type {const} */ (['arm64', 'x64']);

/**
 * `Developer ID Application` identities in the output of `security find-identity -v -p codesigning`.
 * @param {string} output
 * @returns {string[]}
 */
export function parseIdentities(output) {
  return [...output.matchAll(/"(Developer ID Application: [^"]+)"/g)].map(
    (match) => match[1] ?? '',
  );
}

/**
 * The identity to sign with: the one asked for, else the only one. Several identities and no
 * choice is an error: signing as the wrong team cannot be undone after notarization.
 * @param {string[]} identities
 * @param {string | undefined} preferred
 */
export function chooseIdentity(identities, preferred) {
  if (preferred) {
    if (!identities.includes(preferred))
      throw new Error(`No signing identity named "${preferred}" in the keychain.`);
    return preferred;
  }
  if (!identities.length)
    throw new Error(
      'No "Developer ID Application" certificate in the keychain. Create one in Xcode > Settings > Accounts > Manage Certificates (or on developer.apple.com), or build with --unsigned to test the packaging.',
    );
  if (identities.length > 1)
    throw new Error(
      `Several signing identities found; set BKB_SIGN_IDENTITY to one of: ${identities.join(', ')}`,
    );
  return identities[0] ?? '';
}

/**
 * The package.json the packaged app carries: Electron reads its name, version and entry file.
 * @param {{ version: string }} input
 */
export function stagePackageJson({ version }) {
  return {
    name: 'bkb',
    productName: PRODUCT_NAME,
    version,
    description: 'Debugging workspace for React Native and Expo development builds.',
    author: 'Bobby Echo Prasetyo',
    license: 'MIT',
    homepage: 'https://github.com/bobbyecho/bkb#readme',
    main: 'main.cjs',
  };
}

/**
 * @param {{
 *   stage: string, output: string, version: string, electronVersion: string, root: string,
 *   identity: string | undefined, hook: string, adhocHook: string,
 * }} input  identity undefined builds an app with an ad-hoc signature, for local testing and for
 *   a release made before the Developer ID certificate exists
 */
export function builderConfig({
  stage,
  output,
  version,
  electronVersion,
  root,
  identity,
  hook,
  adhocHook,
}) {
  const signed = identity !== undefined;
  const entitlements = join(root, 'assets/mac/entitlements.plist');
  return {
    appId: APP_ID,
    productName: PRODUCT_NAME,
    copyright: 'Copyright © 2026 Bobby Echo Prasetyo',
    electronVersion,
    directories: { app: stage, output },
    // Real files: the agent runs the helper, adb pushes the scrcpy server, and Electron forks
    // the agent, none of which can read from inside an asar archive.
    asar: false,
    npmRebuild: false,
    publish: null,
    // No version in the file name: `releases/latest/download/BKB-arm64.dmg` then always points at the
    // newest DMG. The version is the release tag, the DMG volume name and the README badge.
    artifactName: 'BKB-${arch}.${ext}',
    afterSign: signed ? hook : adhocHook,
    mac: {
      target: [{ target: 'dmg', arch: [...ARCHITECTURES] }],
      category: 'public.app-category.developer-tools',
      icon: join(root, 'assets/brand/app-icon.icns'),
      hardenedRuntime: true,
      gatekeeperAssess: false,
      entitlements,
      entitlementsInherit: entitlements,
      identity: signed ? identity : null,
      notarize: false,
    },
    dmg: { sign: signed, title: `${PRODUCT_NAME} ${version}` },
  };
}

export const artifactNames = () => ARCHITECTURES.map((arch) => `BKB-${arch}.dmg`);

/**
 * Whether a file of apps/desktop/dist belongs in the app: source maps hold the build
 * machine's paths, and the development helper is replaced by the universal one.
 * @param {string} path
 */
export function belongsInApp(path) {
  return !path.endsWith('.map') && basename(path) !== 'darwin-process';
}

/**
 * Copies the runtime bundle to `stage`, adds the app's package.json, the license and the
 * universal helper, and checks the result the way the build does.
 * @param {{ root: string, stage: string, version: string }} input
 */
export async function stageApp({ root, stage, version }) {
  await rm(stage, { recursive: true, force: true });
  await mkdir(stage, { recursive: true });
  await cp(join(root, 'apps/desktop/dist'), stage, { recursive: true, filter: belongsInApp });
  await writeFile(
    join(stage, 'package.json'),
    JSON.stringify(stagePackageJson({ version }), null, 2) + '\n',
  );
  await cp(join(root, 'LICENSE'), join(stage, 'LICENSE'));
  await cp(join(root, 'NOTICE.md'), join(stage, 'NOTICE.md'));
  buildUniversalDarwinProcess(join(stage, 'darwin-process'), MINIMUM_MACOS);
  await checkBundle(stage);
}

/** The exact Electron version the repository pins. */
/** @param {string} root */
export async function pinnedElectron(root) {
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  return manifest.devDependencies.electron;
}

/**
 * Compares dotted OS versions such as `12.0` and `13.3.1`.
 * @param {string} a
 * @param {string} b
 */
export function compareOsVersions(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (difference) return Math.sign(difference);
  }
  return 0;
}

/**
 * @param {string} command
 * @param {string[]} args
 */
function run(command, args) {
  return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

/** @param {string} path */
const plistValue = (path, key) =>
  run('/usr/libexec/PlistBuddy', ['-c', `Print :${key}`, path]).trim();

/** @param {string} binary */
const architectures = (binary) => run('lipo', ['-archs', binary]).trim().split(/\s+/).sort();

/** @param {string} binary */
function minimumOsOf(binary) {
  const match = /minos (\S+)/.exec(run('vtool', ['-arch', 'arm64', '-show-build', binary]));
  return match?.[1] ?? '';
}

/**
 * What is wrong with an app, or an empty list. Every app must verify as sealed; `signed` adds the
 * Developer ID signature, hardened runtime, Gatekeeper and notarization checks.
 * @param {{ app: string, arch: 'arm64' | 'x64', version: string, signed: boolean }} input
 * @returns {string[]}
 */
export function verifyApp({ app, arch, version, signed }) {
  const problems = [];
  const plist = join(app, 'Contents/Info.plist');
  const helper = join(app, 'Contents/Resources/app/darwin-process');
  if (plistValue(plist, 'CFBundleIdentifier') !== APP_ID) problems.push('Wrong bundle identifier.');
  if (plistValue(plist, 'CFBundleShortVersionString') !== version)
    problems.push(`The app version is not ${version}.`);
  const wanted = arch === 'arm64' ? 'arm64' : 'x86_64';
  const executable = join(app, 'Contents/MacOS', PRODUCT_NAME);
  if (architectures(executable).join() !== wanted) problems.push(`The app is not ${wanted} only.`);
  if (architectures(helper).join() !== 'arm64,x86_64')
    problems.push('The helper is not universal.');
  const needed = plistValue(plist, 'LSMinimumSystemVersion');
  if (compareOsVersions(minimumOsOf(helper), needed) > 0)
    problems.push(`The helper needs macOS ${minimumOsOf(helper)}, newer than the app (${needed}).`);
  if (compareOsVersions(needed, MINIMUM_MACOS) > 0)
    problems.push(
      `Electron needs macOS ${needed}; raise MINIMUM_MACOS in mac-package.mjs and the docs.`,
    );
  problems.push(...verifyIntegrity(app, helper));
  if (signed) problems.push(...verifySignature(app, helper));
  return problems;
}

/**
 * What `codesign -dvv` says about a signature, as problems: signed by a Developer ID
 * Application certificate and with the hardened runtime on (notarization requires both).
 * @param {string} description the combined output of `codesign -dvv`
 * @returns {string[]}
 */
export function signatureProblems(description) {
  const problems = [];
  if (!description.includes('Authority=Developer ID Application'))
    problems.push('The app is not signed with a Developer ID Application certificate.');
  if (!/flags=0x[0-9a-f]+\([^)]*runtime[^)]*\)/.test(description))
    problems.push('The hardened runtime is not enabled.');
  return problems;
}

/**
 * @param {string} label @param {string} command @param {string[]} args @param {string[]} problems
 */
function check(label, command, args, problems) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.status !== 0)
    problems.push(`${label} failed: ${(result.stderr || result.stdout).trim()}`);
  return result.stderr + result.stdout;
}

/**
 * The signature, whoever made it, holds together: the bundle is sealed and the helper verifies.
 * An app that fails this is "damaged" to Gatekeeper once it is downloaded.
 * @param {string} app
 * @param {string} helper
 */
function verifyIntegrity(app, helper) {
  const problems = [];
  check('codesign --verify', 'codesign', ['--verify', '--deep', '--strict', app], problems);
  check('codesign on the helper', 'codesign', ['--verify', '--strict', helper], problems);
  return problems;
}

/**
 * @param {string} app
 * @param {string} helper
 */
function verifySignature(app, helper) {
  const problems = [];
  void helper;
  check(
    'Gatekeeper (spctl)',
    'spctl',
    ['--assess', '--type', 'execute', '--verbose=2', app],
    problems,
  );
  check('the notarization ticket (stapler)', 'xcrun', ['stapler', 'validate', app], problems);
  problems.push(...signatureProblems(check('codesign -dvv', 'codesign', ['-dvv', app], problems)));
  return problems;
}

/**
 * Mounts a DMG read-only, runs `verifyApp` on the app inside and unmounts.
 * @param {{ dmg: string, arch: 'arm64' | 'x64', version: string, signed: boolean, scratch: string }} input
 */
export function verifyDmg({ dmg, arch, version, signed, scratch }) {
  const mount = resolve(scratch, `mount-${arch}`);
  execFileSync('mkdir', ['-p', mount]);
  run('hdiutil', ['attach', '-nobrowse', '-readonly', '-noverify', '-mountpoint', mount, dmg]);
  try {
    return verifyApp({ app: join(mount, `${PRODUCT_NAME}.app`), arch, version, signed });
  } finally {
    run('hdiutil', ['detach', mount, '-force']);
  }
}
