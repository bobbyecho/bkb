import { dirname, join, extname, isAbsolute } from 'node:path';
import { realpath, stat } from 'node:fs/promises';
import { isInside, readBounded, sha256 } from './files';
import { MAX_EXPLORER_FILE_BYTES } from '@bkb/protocol/asset-explorer';
import type { ExplorerFile } from '@bkb/protocol/asset-explorer';

export async function assetSourceRoot(projectRoot: string, file: string): Promise<string> {
  if (isInside(projectRoot, file)) return projectRoot;
  const monorepo = await declaredMonorepoRoot(projectRoot);
  if (monorepo && isInside(monorepo, file)) return monorepo;
  throw new Error('Asset is outside the registered application and its declared monorepo.');
}

// The nearest ancestor (up to 8 levels) that declares a pnpm, Yarn or npm workspace.
export async function declaredMonorepoRoot(projectRoot: string): Promise<string | undefined> {
  let parent = dirname(projectRoot);
  for (let depth = 0; depth < 8; depth++) {
    if (await declaredWorkspace(parent)) return parent;
    const next = dirname(parent);
    if (next === parent) return undefined;
    parent = next;
  }
  return undefined;
}
async function declaredWorkspace(root: string): Promise<boolean> {
  try {
    await readBounded(join(root, 'pnpm-workspace.yaml'), 65536);
    return true;
  } catch {
    /* A package.json workspace may grant this ancestor instead. */
  }
  try {
    const content: unknown = JSON.parse(
      (await readBounded(join(root, 'package.json'), 65536)).toString('utf8'),
    );
    return (
      typeof content === 'object' &&
      content !== null &&
      'workspaces' in content &&
      (Array.isArray(content.workspaces) ||
        (typeof content.workspaces === 'object' && content.workspaces !== null))
    );
  } catch {
    return false;
  }
}
export async function readWorkspaceAsset(
  projectRoot: string,
  hint: string,
  extension: string,
  options: { expected?: ExplorerFile; reserve?: (size: number) => void } = {},
): Promise<{ bytes: Buffer; file: ExplorerFile }> {
  const expected = options.expected;
  if (!isAbsolute(hint) || /[\0\r\n]/.test(hint))
    throw new Error('Asset path is not an absolute host file.');
  const path = await realpath(hint);
  const workspaceRoot = await realpath(projectRoot);
  const root = await assetSourceRoot(workspaceRoot, path);
  if (extname(path).slice(1).toLowerCase() !== extension)
    throw new Error('Asset extension does not match its inventory.');
  if (
    !/^(png|jpe?g|gif|webp|ttf|otf|woff2?|svg|mp[34]|m4[av]|wav|aac|ogg|mov|webm|pdf)$/.test(
      extension,
    )
  )
    throw new Error('This asset format is not authorized for file measurement.');
  const before = await stat(path);
  if (!before.isFile() || before.size > MAX_EXPLORER_FILE_BYTES)
    throw new Error('Asset exceeds its regular-file limit.');
  if (
    expected &&
    (path !== expected.path ||
      root !== expected.root ||
      before.dev !== expected.device ||
      before.ino !== expected.inode ||
      before.size !== expected.bytes ||
      before.mtimeMs !== expected.modified ||
      before.ctimeMs !== expected.changed)
  )
    throw new Error('Asset changed since measurement. Measure files again.');
  options.reserve?.(before.size);
  const bytes = await readBounded(path, MAX_EXPLORER_FILE_BYTES);
  const after = await stat(path);
  if (
    (await realpath(hint)) !== path ||
    before.dev !== after.dev ||
    before.ino !== after.ino ||
    before.size !== after.size ||
    before.mtimeMs !== after.mtimeMs ||
    before.ctimeMs !== after.ctimeMs
  )
    throw new Error('Asset changed during measurement.');
  const digest = sha256(bytes);
  if (expected && digest !== expected.sha256)
    throw new Error('Asset content changed. Measure files again.');
  return {
    bytes,
    file: {
      path,
      root,
      workspaceRoot,
      extension,
      bytes: bytes.length,
      sha256: digest,
      device: after.dev,
      inode: after.ino,
      modified: after.mtimeMs,
      changed: after.ctimeMs,
    },
  };
}
