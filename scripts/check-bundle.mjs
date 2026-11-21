import { createHash } from 'node:crypto';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Runtime files the desktop app loads from apps/desktop/dist. A packaged app copies
// this directory unchanged; see docs/DISTRIBUTION.md.
const required = [
  'main.cjs',
  'preload.cjs',
  'agent.cjs',
  'renderer/index.html',
  'app-icon.png',
  'protos/emulator_controller.proto',
  'protos/README.md',
  'scrcpy/scrcpy-server-v5.0.1',
  'scrcpy/LICENSE',
  'licenses/fonts/OFL.txt',
  ...(process.platform === 'darwin' ? ['darwin-process'] : []),
];
const SCRCPY_SHA256 = '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536';

export async function checkBundle(dist) {
  const missing = [];
  for (const file of required) await access(join(dist, file)).catch(() => missing.push(file));
  if (missing.length) throw new Error('Desktop bundle is missing: ' + missing.join(', '));
  const jar = await readFile(join(dist, 'scrcpy/scrcpy-server-v5.0.1'));
  if (createHash('sha256').update(jar).digest('hex') !== SCRCPY_SHA256)
    throw new Error('Bundled scrcpy server does not match its pinned SHA-256.');
}
