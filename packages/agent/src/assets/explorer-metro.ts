import { z } from 'zod';
import { createHash } from 'node:crypto';
import { normalizeMetroEndpoint } from '../metro-endpoint';
import type { ExplorerEntry } from '@bkb/protocol/asset-explorer';
import { MAX_ASSET_ENTRIES, MAX_ASSET_INVENTORY_BYTES } from '@bkb/protocol/asset-explorer';

const metroAssetSchema = z
  .object({
    name: z.string().min(1).max(256),
    type: z.string().regex(/^[a-zA-Z0-9]{1,16}$/),
    files: z.array(z.string().min(1).max(2048)).min(1).max(16),
    scales: z.array(z.number().positive().max(64)).min(1).max(16),
    width: z.number().nonnegative().max(1000000).optional(),
    height: z.number().nonnegative().max(1000000).optional(),
  })
  .refine((asset) => asset.files.length === asset.scales.length, 'Variant/scale mismatch');

export function assetKind(extension: string): ExplorerEntry['kind'] {
  if (/^(png|jpe?g|gif|webp|avif|heic|bmp|ico|svg)$/.test(extension)) return 'image';
  if (/^(ttf|otf|woff2?)$/.test(extension)) return 'font';
  return /^(mp[34]|m4[av]|wav|aac|ogg|mov|webm)$/.test(extension) ? 'media' : 'other';
}
export function metroInventoryUrl(endpoint: string, entry: string, platform: string): URL {
  if (
    !/^[a-zA-Z0-9_@./-]+$/.test(entry) ||
    entry.startsWith('/') ||
    entry.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Use a relative Metro entry path without traversal, query or fragment.');
  const url = new URL(
    '/' + entry.replace(/\.(js|jsx|ts|tsx)$/, '') + '.assets',
    normalizeMetroEndpoint(endpoint),
  );
  url.search = new URLSearchParams({
    platform,
    dev: 'true',
    minify: 'false',
    lazy: 'false',
  }).toString();
  return url;
}
export async function collectMetroAssets(url: URL, signal: AbortSignal): Promise<ExplorerEntry[]> {
  const response = await fetch(url, { signal, redirect: 'error' });
  try {
    if (!response.ok) throw new Error(`Metro asset graph returned HTTP ${response.status}.`);
    const bytes = await readInventoryResponse(response, signal);
    const assets = z.array(metroAssetSchema).max(MAX_ASSET_ENTRIES).parse(JSON.parse(bytes));
    const entries = assets.map((asset): ExplorerEntry => ({
      id: createHash('sha256')
        .update(JSON.stringify([asset.files, asset.scales]))
        .digest('hex'),
      name: asset.name + '.' + asset.type,
      extension: asset.type.toLowerCase(),
      kind: assetKind(asset.type.toLowerCase()),
      pathHint: asset.files[0],
      variants: asset.scales.map((scale, index) => ({ scale, pathHint: asset.files[index] })),
      ...(asset.width === undefined ? {} : { width: asset.width }),
      ...(asset.height === undefined ? {} : { height: asset.height }),
      observation: 'graph-member',
      byteBasis: 'unavailable',
    }));
    if (new Set(entries.map((entry) => entry.id)).size !== entries.length)
      throw new Error('Metro asset graph contains duplicate variant identities.');
    return entries;
  } finally {
    await response.body?.cancel().catch(() => undefined);
  }
}
async function readInventoryResponse(response: Response, signal: AbortSignal): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Metro asset graph returned no body.');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      signal.throwIfAborted();
      const chunk = await reader.read();
      if (chunk.done) break;
      const value: unknown = chunk.value;
      if (!(value instanceof Uint8Array)) throw new Error('Invalid asset response chunk.');
      bytes += value.byteLength;
      if (bytes > MAX_ASSET_INVENTORY_BYTES) throw new Error('Metro asset graph exceeds 1 MiB.');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
