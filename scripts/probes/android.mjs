import { execute } from './process.mjs';
import { checksumFile } from './evidence.mjs';

export function android(serial) {
  return (args, options) => execute('adb', ['-s', serial, ...args], options);
}

export function emulator(serial, args, options) {
  const reply = JSON.parse(
    execute(
      process.env.BKB_ORCA_COMMAND ?? 'orca',
      ['emulator', ...args, '--device', serial, '--json'],
      options,
    ),
  );
  if (!reply.ok) throw new Error(reply.error?.message ?? 'Emulator operation failed.');
  return reply.result;
}

export async function ensureInstalled(serial, fixture) {
  const sha256 = await checksumFile(fixture.apk);
  const adb = android(serial);
  function installedChecksum() {
    let listing;
    try {
      listing = adb(['shell', 'pm', 'path', fixture.appId]);
    } catch (error) {
      if (error.status === 1 && !error.stdout?.trim() && !error.stderr?.trim()) return undefined;
      throw error;
    }
    const paths = listing.trim().split('\n');
    if (paths.length !== 1 || !paths[0].startsWith('package:')) return undefined;
    return adb(['shell', 'sha256sum', paths[0].slice(8).trim()]).split(/\s+/)[0];
  }
  const reused = installedChecksum() === sha256;
  if (!reused) {
    emulator(serial, ['install', fixture.apk, '--reinstall'], { timeout: 120000 });
    if (installedChecksum() !== sha256)
      throw new Error('Installed fixture APK checksum differs from the built artifact.');
  }
  return { sha256, reused };
}

function findButton(node, appId) {
  const children = node.children ?? [];
  if (
    node.packageName === appId &&
    node.clickable &&
    /send custom event/i.test([node.text, node.contentDesc, JSON.stringify(children)].join(' '))
  )
    return node;
  for (const child of children) {
    const button = findButton(child, appId);
    if (button) return button;
  }
}

export function pressFixtureButton(serial, appId) {
  const tree = emulator(serial, ['ax']);
  const button = findButton(tree, appId);
  if (!button) {
    const error = new Error('Fixture custom-event button was not found in the observed tree.');
    error.observedTree = tree;
    throw error;
  }
  const size = android(serial)(['shell', 'wm', 'size']);
  const dimensions = [...size.matchAll(/(\d+)x(\d+)/g)].at(-1);
  if (!dimensions) throw new Error('Device dimensions are unavailable.');
  const { left, right, top, bottom } = button.bounds;
  const x = (left + right) / (2 * Number(dimensions[1]));
  const y = (top + bottom) / (2 * Number(dimensions[2]));
  if (x < 0 || x > 1 || y < 0 || y > 1) throw new Error('Fixture button bounds are invalid.');
  emulator(serial, ['tap', String(x), String(y)]);
  return { action: 'Send custom event', bounds: button.bounds };
}

// The innermost clickable node of the app whose text, description or children name the label.
function findLabelled(node, label) {
  const children = node.children ?? [];
  const text = [node.text, node.contentDesc, JSON.stringify(children)].join(' ').toLowerCase();
  if (
    node.clickable &&
    text.includes(label.toLowerCase()) &&
    !children.some((c) => findLabelled(c, label))
  )
    return node;
  for (const child of children) {
    const found = findLabelled(child, label);
    if (found) return found;
  }
}

// Taps the button of the foreground app that carries the label.
export function pressButton(serial, label) {
  const button = findLabelled(emulator(serial, ['ax']), label);
  if (!button) throw new Error('The button "' + label + '" was not found in the observed tree.');
  const size = android(serial)(['shell', 'wm', 'size']);
  const dimensions = [...size.matchAll(/(\d+)x(\d+)/g)].at(-1);
  if (!dimensions) throw new Error('Device dimensions are unavailable.');
  const { left, right, top, bottom } = button.bounds;
  emulator(serial, [
    'tap',
    String((left + right) / (2 * Number(dimensions[1]))),
    String((top + bottom) / (2 * Number(dimensions[2]))),
  ]);
}

export function launchFixture(serial, fixture) {
  android(serial)(['shell', 'am', 'force-stop', fixture.appId]);
  if (fixture.expo) {
    const url = new URL('bkb-expo58://expo-development-client/');
    url.searchParams.set('url', `http://127.0.0.1:${fixture.port}`);
    url.searchParams.set('__expo_disable_onboarding', '1');
    url.searchParams.set('__expo_disable_auto_launch', '1');
    url.searchParams.set('__expo_disable_fab', '1');
    if (url.href.includes("'")) throw new Error('Unexpected quote in fixture development URL.');
    const result = android(serial)([
      'shell',
      'am',
      'start',
      '-W',
      '-n',
      `${fixture.appId}/.MainActivity`,
      '-a',
      'android.intent.action.VIEW',
      '-d',
      `'${url.href}'`,
    ]);
    if (!result.includes('Status: ok'))
      throw new Error('Expo development-client launch did not succeed: ' + result);
    return;
  }
  emulator(serial, ['launch', fixture.appId, '--activity', '.MainActivity']);
}

export function reversePort(adb, devicePort, hostPort, cleanup) {
  const remote = 'tcp:' + devicePort;
  const previous = adb(['reverse', '--list'])
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .find((fields) => fields[1] === remote)?.[2];
  // BKB's agent already forwards the SDK port to a device it discovers.
  if (previous === 'tcp:' + hostPort) return;
  adb(['reverse', remote, 'tcp:' + hostPort]);
  cleanup.push(() =>
    previous ? adb(['reverse', remote, previous]) : adb(['reverse', '--remove', remote]),
  );
}

export function configureDebugHost(adb, appId, port, cleanup) {
  adb(['shell', 'am', 'force-stop', appId]);
  const file = 'shared_prefs/' + appId + '_preferences.xml';
  let previous;
  try {
    previous = adb(['shell', 'run-as', appId, 'cat', file]);
  } catch (error) {
    if (!error.stderr?.includes('No such file')) throw error;
  }
  const write = (xml) =>
    adb(['shell', 'run-as', appId, 'sh', '-c', "'cat > " + file + "'"], { input: xml });
  const entry = '<string name="debug_http_host">127.0.0.1:' + port + '</string>';
  let xml = previous ?? '<?xml version="1.0" encoding="utf-8"?><map></map>';
  if (xml.includes('name="debug_http_host"'))
    xml = xml.replace(/<string name="debug_http_host">[^<]*<\/string>/, entry);
  else if (xml.includes('</map>')) xml = xml.replace('</map>', entry + '</map>');
  else if (/<map\s*\/>/.test(xml)) xml = xml.replace(/<map\s*\/>/, '<map>' + entry + '</map>');
  else throw new Error('Unrecognized debug preferences XML.');
  cleanup.push(() =>
    previous === undefined ? adb(['shell', 'run-as', appId, 'rm', '-f', file]) : write(previous),
  );
  write(xml);
}
