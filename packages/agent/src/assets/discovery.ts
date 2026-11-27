import { join, relative, sep } from 'node:path';
import { realpath } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { z } from 'zod';
import type { Project } from '@bkb/protocol';
import { readBounded } from './files';
import { metroInventoryUrl } from './explorer-metro';
import { resolveExpoEntry } from './entry';
import { declaredMonorepoRoot } from './authorization';

export async function resolveAssetEntry(project: Project): Promise<string> {
  const metadata = z
    .object({ main: z.string().optional() })
    .parse(
      JSON.parse((await readBounded(join(project.root, 'package.json'), 65536)).toString('utf8')),
    );
  let entry = (metadata.main ?? 'index').replace(/^\.\//, '');
  if (project.expoVersion !== undefined) {
    const root = await realpath(project.root);
    const resolveModule = createRequire(join(root, 'package.json')).resolve;
    // Expo's Metro serves files from the monorepo root when there is one, so a bundle path
    // such as apps/cashier/index is relative to that root, not to the app.
    const serverRoot = (await declaredMonorepoRoot(root)) ?? root;
    entry = relative(
      serverRoot,
      resolveExpoEntry(resolveModule, metadata.main ?? 'node_modules/expo/AppEntry.js'),
    )
      .split(sep)
      .join('/');
  }
  metroInventoryUrl('http://127.0.0.1:1', entry, 'android');
  return entry;
}
