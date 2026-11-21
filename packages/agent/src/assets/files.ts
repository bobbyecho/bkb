import { open, realpath } from 'node:fs/promises';
import { constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { isAbsolute, relative, resolve, sep } from 'node:path';

export const MAX_BUNDLE_BYTES = 64 * 1024 * 1024;
export const MAX_MAP_BYTES = 128 * 1024 * 1024;
export const MAX_ASSET_BYTES = 64 * 1024 * 1024;
export function sha256(bytes: string | Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}
export function isInside(root: string, file: string): boolean {
  const part = relative(root, file);
  return part !== '..' && !part.startsWith('..' + sep) && !isAbsolute(part);
}
export async function readBounded(file: string, maxBytes: number): Promise<Buffer> {
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.size > maxBytes)
      throw new Error('Artifact file exceeds its regular-file size limit.');
    const bytes = Buffer.alloc(Math.min(maxBytes + 1, metadata.size + 1));
    let used = 0;
    while (used < bytes.length) {
      const read = await handle.read(bytes, used, bytes.length - used, used);
      if (!read.bytesRead) break;
      used += read.bytesRead;
    }
    if (used !== metadata.size) throw new Error('Artifact changed while being read.');
    return bytes.subarray(0, used);
  } finally {
    await handle.close();
  }
}
export async function readArtifact(
  root: string,
  file: { path: string; sha256: string },
  limit: number,
): Promise<Buffer> {
  if (isAbsolute(file.path)) throw new Error('Artifact paths must be relative to the manifest.');
  const canonical = await realpath(resolve(root, file.path));
  if (!isInside(root, canonical)) throw new Error('Artifact escapes its manifest directory.');
  const bytes = await readBounded(canonical, limit);
  if (sha256(bytes) !== file.sha256) throw new Error('Artifact checksum mismatch: ' + file.path);
  if ((await realpath(resolve(root, file.path))) !== canonical)
    throw new Error('Artifact path changed during import.');
  return bytes;
}
