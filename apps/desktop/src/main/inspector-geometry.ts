import { randomUUID } from 'node:crypto';
import type { NativeBinding, InspectorGeometry, PreviewFrame } from '@bkb/protocol';
import { runNative } from '../../../../packages/agent/src/native/platform';
import { androidSerial } from '../../../../packages/agent/src/native/android';
import type { RunNative } from '../../../../packages/agent/src/native/types';
export interface ScreenOrigin {
  x: number;
  y: number;
}
export function assertInspectorCapture(
  frame: PreviewFrame,
  geometry: InspectorGeometry,
  platform: 'ios' | 'android',
): void {
  if (
    platform === 'ios' &&
    frame.width < frame.height &&
    geometry.screen.width > geometry.screen.height
  )
    throw new Error(
      'Install the optional BKBInspector pod and rebuild the development app for landscape inspection, or return the Simulator to portrait.',
    );
}
const ORIGIN_ATTEMPTS = 5;
const ORIGIN_RETRY_MS = 600;

// Where the app's content sits on the screen, from a UI Automator dump. Right after the app
// opens (Connect prepares Inspect as soon as the screen appears) the dump fails for a moment
// ("null root node", "could not get idle state", or no app content yet), so it is retried.
export async function inspectorOrigin(
  binding: NativeBinding,
  signal: AbortSignal,
  run: RunNative = runNative,
  retryMs = ORIGIN_RETRY_MS,
): Promise<ScreenOrigin> {
  if (binding.platform === 'ios') return { x: 0, y: 0 };
  const serial = androidSerial(binding.deviceId);
  let last: unknown;
  for (let attempt = 0; attempt < ORIGIN_ATTEMPTS; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, retryMs));
    try {
      return await readOrigin(serial, binding.appId, signal, run);
    } catch (error) {
      if (signal.aborted) throw error;
      last = error;
    }
  }
  throw new Error(
    "Could not read the app's screen layout from the device. The app may still be starting " +
      'or animating; try Inspect again.',
    { cause: last },
  );
}

async function readOrigin(
  serial: string,
  appId: string,
  signal: AbortSignal,
  run: RunNative,
): Promise<ScreenOrigin> {
  const file = '/data/local/tmp/bkb-inspector-' + randomUUID() + '.xml';
  try {
    await run('adb', ['-s', serial, 'shell', 'uiautomator', 'dump', file], signal);
    const xml = await run('adb', ['-s', serial, 'shell', 'cat', file], signal);
    return parseInspectorOrigin(xml, appId);
  } finally {
    await run('adb', ['-s', serial, 'shell', 'rm', '-f', file]).catch(() => '');
  }
}
export function parseInspectorOrigin(xml: string, appId: string): ScreenOrigin {
  const nodes = xml.match(/<node\b[^>]*>/g) ?? [];
  const content = nodes.filter(
    (node) =>
      node.includes('resource-id="android:id/content"') && node.includes('package="' + appId + '"'),
  );
  if (content.length !== 1)
    throw new Error(
      'Cannot identify the foreground application content bounds. Bring the selected app to the front and retry.',
    );
  const bounds = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(content[0] ?? '');
  if (!bounds || Number(bounds[3]) <= Number(bounds[1]) || Number(bounds[4]) <= Number(bounds[2]))
    throw new Error('Invalid native application content bounds.');
  return { x: Number(bounds[1]), y: Number(bounds[2]) };
}
export function inspectorPoint(
  frame: PreviewFrame,
  geometry: InspectorGeometry,
  origin: ScreenOrigin,
  x: number,
  y: number,
): { x: number; y: number } {
  if (
    Math.abs(frame.width - geometry.screen.width * geometry.pixelRatio) > 2 ||
    Math.abs(frame.height - geometry.screen.height * geometry.pixelRatio) > 2
  )
    throw new Error(
      'Screen dimensions changed or differ from the runtime. Capture a new inspection frame.',
    );
  const point = {
    x: (x * frame.width - origin.x) / geometry.pixelRatio - geometry.root.pageX,
    y: (y * frame.height - origin.y) / geometry.pixelRatio - geometry.root.pageY,
  };
  if (
    point.x < 0 ||
    point.y < 0 ||
    point.x >= geometry.root.width ||
    point.y >= geometry.root.height
  )
    throw new Error('Choose a point inside the application root.');
  return point;
}
