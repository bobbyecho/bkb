// `pnpm version:sync [version]`: writes the version to every manifest, plugin peer range,
// podspec and fixture archive reference. Without an argument it copies the root version;
// with one it sets that version first. `--check` only reports what is out of step.
import { readVersion, syncVersions, versionMismatches } from './release/version-sync.mjs';

const [first, second] = process.argv.slice(2);
const check = first === '--check' || second === '--check';
const requested = [first, second].find((value) => value && value !== '--check');
const version = requested ?? (await readVersion());

if (check) {
  const stale = await versionMismatches('.', version);
  console.log(
    stale.length
      ? `Out of step with ${version}:\n  ${stale.join('\n  ')}`
      : `All files say ${version}.`,
  );
  process.exitCode = stale.length ? 1 : 0;
} else {
  const changed = await syncVersions('.', version);
  console.log(
    changed.length ? `Set ${version} in:\n  ${changed.join('\n  ')}` : `Already ${version}.`,
  );
}
