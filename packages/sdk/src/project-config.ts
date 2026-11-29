import type { BkbConfig } from './types';

// bkb.config.json as the Babel plugin injects it: format 2 holds one block per platform, format
// 1 held one `app` block for both. Only what the SDK needs is typed here.
export interface BkbProjectFile {
  projectId: string;
  token: string;
  name?: string;
  android?: { id?: string };
  ios?: { id?: string };
  app?: { id: string; name?: string; version?: string };
  metro?: { port?: number };
  connection?: { endpoint?: string };
}

// The configuration the SDK connects with for the platform the app runs on, or null when the
// file names no application ID for it.
export function resolveProjectConfig(
  file: BkbProjectFile | null,
  platform: string | undefined,
): BkbConfig | null {
  if (!file) return null;
  const block = platform === 'ios' ? file.ios : file.android;
  const id = block?.id ?? file.app?.id;
  if (!id) return null;
  const name = file.name ?? file.app?.name;
  const version = file.app?.version;
  return {
    projectId: file.projectId,
    token: file.token,
    app: { id, ...(name ? { name } : {}), ...(version ? { version } : {}) },
    ...(file.metro ? { metro: file.metro } : {}),
    ...(file.connection ? { connection: file.connection } : {}),
  };
}
