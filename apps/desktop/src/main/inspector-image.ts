import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { InspectorGeometry, PreviewFrame } from '@bkb/protocol';
import { readBounded } from '../../../../packages/agent/src/assets/files';
import { pngScreen } from './preview-capture';

const execute = promisify(execFile);
export function inspectorImageRotation(geometry: InspectorGeometry): number {
  switch (geometry.interfaceOrientation) {
    case 'landscape-left':
      return 90;
    case 'landscape-right':
      return 270;
    case 'portrait-upside-down':
      return 180;
    case 'portrait':
    case undefined:
      return 0;
  }
}
export async function normalizeInspectionFrame(
  frame: PreviewFrame,
  geometry: InspectorGeometry,
  platform: 'ios' | 'android',
  signal: AbortSignal,
): Promise<PreviewFrame> {
  const rotation = platform === 'ios' ? inspectorImageRotation(geometry) : 0;
  if (!rotation) return frame;
  if (frame.width > frame.height)
    throw new Error(
      'Simulator framebuffer format changed. Capture orientation cannot be verified.',
    );
  const bytes = Buffer.from(frame.image.slice('data:image/png;base64,'.length), 'base64');
  pngScreen(bytes);
  const directory = await mkdtemp(join(tmpdir(), 'bkb-inspection-'));
  try {
    const file = join(directory, 'frame.png');
    await writeFile(file, bytes, { mode: 0o600, flag: 'wx' });
    await execute('/usr/bin/sips', ['--rotate', String(rotation), file], {
      signal,
      timeout: 4000,
      maxBuffer: 16384,
      killSignal: 'SIGKILL',
    });
    const normalized = pngScreen(await readBounded(file, 16 * 1024 * 1024));
    if (
      Math.abs(normalized.width - geometry.screen.width * geometry.pixelRatio) > 2 ||
      Math.abs(normalized.height - geometry.screen.height * geometry.pixelRatio) > 2
    )
      throw new Error('Native orientation and Simulator capture dimensions differ. Capture again.');
    return { ...frame, ...normalized };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
