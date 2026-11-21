import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { SessionStore } from './store';
import { startSdkServer } from './sdk-server';
const schema = z.strictObject({ version: z.literal(1), port: z.number().int().min(1).max(65535) });
export async function startLocalListener(
  store: SessionStore,
  directory: string,
): Promise<() => Promise<void>> {
  const file = join(directory, 'sdk-listener.json');
  let port = 0;
  try {
    const content = await readFile(file, 'utf8');
    if (content.length > 65536) throw new Error('SDK listener configuration is too large.');
    port = schema.parse(JSON.parse(content)).port;
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
      throw new Error('Could not read the saved SDK listener port.', { cause: error });
  }
  const close = await startSdkServer(store, port).catch((error: unknown) => {
    throw new Error(`Could not open the SDK listener${port ? ` on saved port ${port}` : ''}.`, {
      cause: error,
    });
  });
  if (port === 0) {
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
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
  return close;
}
