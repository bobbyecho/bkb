import { join } from 'node:path';
import type { Device, Project } from '@bkb/protocol';
import type { RunNative } from './native/types';
import { runNative } from './native/platform';
import { readJsonFile } from './json-file';

export interface LaunchPlan {
  appId: string;
  port: number;
  expoScheme?: string | undefined;
}

// Expo development builds (expo-dev-client) register "exp+<slug>" for their dev-client links.
// A project without expo-dev-client (bare Expo) has no such link and opens like an RN CLI app.
export async function expoScheme(project: Project): Promise<string | undefined> {
  if (project.framework !== 'expo') return undefined;
  if (!(await readJsonFile(join(project.root, 'node_modules/expo-dev-client/package.json'))))
    return undefined;
  const config = (await readJsonFile(join(project.root, 'app.json'))) as
    { expo?: { slug?: unknown } } | undefined;
  return typeof config?.expo?.slug === 'string' ? 'exp+' + config.expo.slug : undefined;
}

// The dev-client scheme the app installed on an Android device registers, read from the device:
// right for an app.config.js slug and for a build variant, and absent for a bare Expo build.
export async function installedDevClientScheme(
  device: Device,
  appId: string,
  run: RunNative = runNative,
): Promise<string | undefined> {
  const output = await run('adb', [
    '-s',
    device.id.slice(8),
    'shell',
    'dumpsys',
    'package',
    appId,
  ]).catch(() => '');
  return /Scheme: "(exp\+[^"]+)"/.exec(output)?.[1];
}

// How Connect opens an Expo app: its dev-client link when it has one, else the debug host.
export async function launchScheme(
  project: Project,
  device: Device,
  appId: string,
  run: RunNative = runNative,
): Promise<string | undefined> {
  if (project.framework !== 'expo') return undefined;
  return device.platform === 'android'
    ? installedDevClientScheme(device, appId, run)
    : expoScheme(project);
}

export function devClientLink(scheme: string, port: number): string {
  return `${scheme}://expo-development-client/?url=${encodeURIComponent(`http://127.0.0.1:${port}`)}`;
}

// Sets RN's dev-server host in the app's shared preferences, keeping other entries.
export function withDebugHost(xml: string | undefined, port: number): string {
  const entry = `<string name="debug_http_host">127.0.0.1:${port}</string>`;
  const current = xml?.includes('<map') ? xml : '<?xml version="1.0" encoding="utf-8"?><map></map>';
  if (current.includes('name="debug_http_host"'))
    return current.replace(/<string name="debug_http_host">[^<]*<\/string>/, entry);
  if (/<map\s*\/>/.test(current)) return current.replace(/<map\s*\/>/, `<map>${entry}</map>`);
  return current.replace('</map>', entry + '</map>');
}

// Whether the development build is installed on the device.
export async function appInstalled(
  device: Device,
  appId: string,
  run: RunNative = runNative,
): Promise<boolean> {
  // `pm path` exits with an error when the package is missing.
  if (device.platform === 'android')
    return run('adb', ['-s', device.id.slice(8), 'shell', 'pm', 'path', appId]).then(
      (output) => !!output.trim(),
      () => false,
    );
  return run('xcrun', ['simctl', 'get_app_container', device.id.slice(4), appId]).then(
    () => true,
    () => false,
  );
}

// The one installed Android package that is a build variant of `appId` (`<appId>.staging`,
// `<appId>.debug`), for a project whose ID changes per variant. Undefined when there is none
// or more than one, so BKB never guesses between variants.
export async function installedVariant(
  device: Device,
  appId: string,
  run: RunNative = runNative,
): Promise<string | undefined> {
  if (device.platform !== 'android') return undefined;
  const output = await run('adb', [
    '-s',
    device.id.slice(8),
    'shell',
    'pm',
    'list',
    'packages',
    appId,
  ]).catch(() => '');
  const variants = output
    .split('\n')
    .map((line) => line.trim().replace(/^package:/, ''))
    .filter((name) => name.startsWith(appId + '.'));
  return variants.length === 1 ? variants[0] : undefined;
}

// Launches the installed development build on the device, pointed at the project's Metro.
export async function launchApp(
  device: Device,
  plan: LaunchPlan,
  run: RunNative = runNative,
): Promise<void> {
  if (device.status !== 'connected') throw new Error('Connect or boot the selected device first.');
  if (device.platform === 'android') return launchAndroid(device.id.slice(8), plan, run);
  if (device.kind !== 'simulator') throw new Error('Physical iOS devices are not supported.');
  return launchSimulator(device.id.slice(4), plan, run);
}

// Starting an app cold can take longer than the default command timeout.
const LAUNCH_TIMEOUT_MS = 30_000;

async function launchAndroid(serial: string, plan: LaunchPlan, run: RunNative): Promise<void> {
  const adb = (args: string[]): Promise<string> =>
    run('adb', ['-s', serial, ...args], undefined, LAUNCH_TIMEOUT_MS);
  if (
    !(await appInstalled(
      { id: 'android:' + serial, platform: 'android' } as Device,
      plan.appId,
      run,
    ))
  )
    throw new Error(`${plan.appId} is not installed on this device. Use Build & install first.`);
  await adb(['reverse', `tcp:${plan.port}`, `tcp:${plan.port}`]);
  await adb(['shell', 'am', 'force-stop', plan.appId]);
  if (plan.expoScheme) {
    const link = devClientLink(plan.expoScheme, plan.port);
    await adb(['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `'${link}'`]);
    return;
  }
  const file = `shared_prefs/${plan.appId}_preferences.xml`;
  const previous = await adb(['shell', 'run-as', plan.appId, 'cat', file]).catch(() => undefined);
  const xml = withDebugHost(previous, plan.port);
  await adb([
    'shell',
    'run-as',
    plan.appId,
    'sh',
    '-c',
    `'mkdir -p shared_prefs && printf %s ${shellQuote(xml)} > ${file}'`,
  ]);
  await adb(['shell', 'monkey', '-p', plan.appId, '-c', 'android.intent.category.LAUNCHER', '1']);
}

async function launchSimulator(udid: string, plan: LaunchPlan, run: RunNative): Promise<void> {
  const simctl = (args: string[]): Promise<string> =>
    run('xcrun', ['simctl', ...args], undefined, LAUNCH_TIMEOUT_MS);
  await simctl(['get_app_container', udid, plan.appId]).catch(() => {
    throw new Error(`${plan.appId} is not installed on this Simulator. Use Build & install first.`);
  });
  if (plan.expoScheme) {
    await simctl(['openurl', udid, devClientLink(plan.expoScheme, plan.port)]);
    return;
  }
  await simctl([
    'launch',
    '--terminate-running-process',
    udid,
    plan.appId,
    '-RCT_jsLocation',
    `127.0.0.1:${plan.port}`,
  ]);
}

// Quotes for the device shell inside the outer single-quoted `sh -c` string.
function shellQuote(value: string): string {
  return `"${value.replace(/(["\\$`])/g, '\\$1')}"`;
}
