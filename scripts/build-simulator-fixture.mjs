import { execFileSync } from 'node:child_process';
import { openSync, closeSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { selectFixture } from './probes/fixtures.mjs';
import { checkInspectorNative } from './check-inspector-native.mjs';
const fixture = selectFixture(process.argv[2]);
if (fixture.name !== 'rn-070')
  throw new Error('Only the existing RN 0.70 Simulator build is verified by this script.');
const serial = process.env.BKB_IOS_UDID;
if (!serial || !/^[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}$/.test(serial))
  throw new Error('Select BKB_IOS_UDID explicitly.');
const directory = resolve('.bkb-local/ios', fixture.name);
await mkdir(directory, { recursive: true });
const version = (await readFile(join(fixture.root, '.nvmrc'), 'utf8')).trim();
const node = join(homedir(), '.nvm/versions/node/v' + version, 'bin/node');
const env = {
  ...process.env,
  PATH: dirname(node) + ':' + process.env.PATH,
  RCT_NEW_ARCH_ENABLED: '0',
  RCT_NO_LAUNCH_PACKAGER: '1',
};
run('pod', ['install'], join(fixture.root, 'ios'), 'pods.log');
checkInspectorNative(true);
run(
  'xcodebuild',
  [
    '-workspace',
    join(fixture.root, 'ios/BkbHermes.xcworkspace'),
    '-scheme',
    'BkbHermes',
    '-configuration',
    'Debug',
    '-sdk',
    'iphonesimulator',
    '-destination',
    'id=' + serial,
    '-derivedDataPath',
    join(directory, 'DerivedData'),
    'CODE_SIGNING_ALLOWED=NO',
    'PRODUCT_BUNDLE_IDENTIFIER=' + fixture.appId,
    'RCT_METRO_PORT=' + fixture.port,
    'build',
  ],
  process.cwd(),
  'build.log',
);
const app = join(directory, 'DerivedData/Build/Products/Debug-iphonesimulator/BkbHermes.app');
run('xcrun', ['simctl', 'install', serial, app], process.cwd(), 'install.log');
console.log('Installed RN 0.70 Simulator fixture. Build logs: ' + directory);
function run(command, args, cwd, filename) {
  const file = openSync(join(directory, filename), 'w', 0o600);
  try {
    execFileSync(command, args, { cwd, env, stdio: ['ignore', file, file], timeout: 600000 });
  } catch (error) {
    throw new Error(command + ' failed. See ' + join(directory, filename), { cause: error });
  } finally {
    closeSync(file);
  }
}
