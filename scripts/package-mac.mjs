// `pnpm package:mac [--unsigned] [--skip-build] [--version X.Y.Z]`: builds the macOS app as one
// DMG per architecture (arm64 and x64) in .bkb-local/release/<version>, signed with the
// Developer ID certificate in the keychain, notarized with the notarytool profile named by
// BKB_NOTARY_PROFILE (default `bkb-notary`) and verified. --unsigned skips signing and
// notarization: enough to test the packaging, or to hand the app to people who accept
// macOS's first-open confirmation (`pnpm release --unnotarized` publishes it that way).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { build, Platform } from 'electron-builder';
import {
  ARCHITECTURES,
  artifactNames,
  builderConfig,
  chooseIdentity,
  parseIdentities,
  pinnedElectron,
  stageApp,
  verifyDmg,
} from './release/mac-package.mjs';
import { readVersion } from './release/version-sync.mjs';

const root = resolve('.');
const flags = new Set(process.argv.slice(2));
const versionFlag = process.argv.indexOf('--version');
const version = versionFlag > -1 ? (process.argv[versionFlag + 1] ?? '') : await readVersion(root);
const unsigned = flags.has('--unsigned');
const profile = process.env.BKB_NOTARY_PROFILE ?? 'bkb-notary';
const output = join(root, '.bkb-local/release', version);
const stage = join(root, '.bkb-local/stage');

function signingIdentity() {
  const listing = execFileSync('security', ['find-identity', '-v', '-p', 'codesigning'], {
    encoding: 'utf8',
  });
  const identity = chooseIdentity(parseIdentities(listing), process.env.BKB_SIGN_IDENTITY);
  try {
    execFileSync('xcrun', ['notarytool', 'history', '--keychain-profile', profile], {
      stdio: 'ignore',
    });
  } catch {
    throw new Error(
      `The notarytool profile "${profile}" is missing or rejected. Create it once with: xcrun notarytool store-credentials ${profile}`,
    );
  }
  return identity;
}

async function sha256(file) {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex');
}

const identity = unsigned ? undefined : signingIdentity();
if (!flags.has('--skip-build')) execFileSync('pnpm', ['build'], { stdio: 'inherit' });
await stageApp({ root, stage, version });
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
process.env.BKB_NOTARY_PROFILE = profile;
await build({
  targets: Platform.MAC.createTarget(),
  config: builderConfig({
    stage,
    output,
    version,
    root,
    electronVersion: await pinnedElectron(root),
    identity,
    hook: join(root, 'scripts/release/notarize-app.cjs'),
    adhocHook: join(root, 'scripts/release/adhoc-sign-app.cjs'),
  }),
});

const scratch = join(root, '.bkb-local/verify');
await mkdir(scratch, { recursive: true });
let failed = false;
for (const [index, name] of artifactNames().entries()) {
  const file = join(output, name);
  const arch = ARCHITECTURES[index];
  const problems = verifyDmg({ dmg: file, arch, version, signed: !unsigned, scratch });
  console.log(`${problems.length ? '✖' : '✔'} ${name}  ${(await sha256(file)).slice(0, 12)}`);
  for (const problem of problems) console.log(`    ${problem}`);
  failed ||= problems.length > 0;
}
if (unsigned)
  console.log(
    '\nUNSIGNED build (ad-hoc signed): macOS asks to confirm the first time it is opened (System Settings > Privacy & Security > Open Anyway), or run: xattr -cr /Applications/BKB.app',
  );
process.exit(failed ? 1 : 0);
