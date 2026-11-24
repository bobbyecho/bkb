import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { DEFAULT_SDK_PORT } from '@bkb/protocol';
import type { SessionStore } from './store';
import { startSdkServer } from './sdk-server';
const schema = z.strictObject({ version: z.literal(1), port: z.number().int().min(1).max(65535) });

async function readSavedPort(file: string): Promise<number | undefined> {
  try {
    const content = await readFile(file, 'utf8');
    if (content.length > 65536) throw new Error('SDK listener configuration is too large.');
    return schema.parse(JSON.parse(content)).port;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return undefined;
    throw new Error('Could not read the saved SDK listener port.', { cause: error });
  }
}

function isPortInUse(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'EADDRINUSE';
}

// Opens the SDK listener on the preferred port (8347 by default, so a project's
// bkb.config.json needs no endpoint). When that port is taken it falls back to the port saved
// by an earlier run, then to a random one that is saved for the next start.
export async function startLocalListener(
  store: SessionStore,
  directory: string,
  preferredPort = DEFAULT_SDK_PORT,
): Promise<() => Promise<void>> {
  const file = join(directory, 'sdk-listener.json');
  const saved = await readSavedPort(file);
  // A preferred port of 0 means no preference: the saved port still comes first.
  const ordered = preferredPort ? [preferredPort, saved] : [saved];
  const candidates = [...new Set([...ordered, 0].filter((port) => port !== undefined))];
  let lastError: unknown;
  for (const port of candidates) {
    try {
      const close = await startSdkServer(store, port);
      if (port === 0) await rememberRandomPort(store, file, close);
      return close;
    } catch (error) {
      if (!isPortInUse(error))
        throw new Error('Could not open the SDK listener.', { cause: error });
      lastError = error;
    }
  }
  throw new Error('Could not open the SDK listener.', { cause: lastError });
}

async function rememberRandomPort(
  store: SessionStore,
  file: string,
  close: () => Promise<void>,
): Promise<void> {
  try {
    await mkdir(join(file, '..'), { recursive: true, mode: 0o700 });
    await writeFile(
      file + '.tmp',
      JSON.stringify({ version: 1, port: Number(new URL(store.endpoint).port) }),
      { mode: 0o600 },
    );
    await rename(file + '.tmp', file);
  } catch (error) {
    await close();
    throw error;
  }
}
