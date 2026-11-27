import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve('fixtures/expo-058');
const fixtureRequire = createRequire(join(root, 'package.json'));
const plugin = fixtureRequire('@bkbdev/core/inspector/expo');
const original =
  "platform :ios, '15.1'\ntarget 'BkbExpo58' do\n  use_expo_modules!\n  target 'Tests' do\n  end\nend\n";
async function apply(contents, platformProjectRoot = join(root, 'ios')) {
  const config = plugin({ name: 'BKB', slug: 'bkb' });
  assert.equal(config.mods.android, undefined);
  const result = await config.mods.ios.podfile({
    ...config,
    modRequest: { projectRoot: root, platformProjectRoot },
    modResults: { language: 'rb', contents },
  });
  return result.modResults.contents;
}
const configured = await apply(original);
assert.equal((configured.match(/pod 'BKBInspector'/g) ?? []).length, 1);
assert(configured.includes('../node_modules/@bkbdev/core/inspector'));
assert(configured.includes('use_expo_modules!'));
assert.equal(await apply(configured), configured);
execFileSync('ruby', ['-c'], { input: configured, stdio: ['pipe', 'pipe', 'pipe'] });
const quotedPath = await apply(original, join(root, "ios project's folder"));
execFileSync('ruby', ['-c'], { input: quotedPath, stdio: ['pipe', 'pipe', 'pipe'] });
await assert.rejects(apply("platform :ios, '15.1'\n"), /application target/);
console.log(
  'Expo 58 inspector plugin passed: actual Podfile mod, preserved setup, idempotence, quoted paths and invalid target rejection.',
);
