import { resolve } from 'node:path';
import { realpath } from 'node:fs/promises';
import type { AssetRow } from '@bkb/protocol/assets-workbench';
import { readBounded, sha256 } from '../../../../packages/agent/src/assets/files';
import { assetSourceRoot } from '../../../../packages/agent/src/assets/authorization';
import { openSourceInEditor } from './source-editor';
import type { EditorCommandRunner } from './source-editor';

export async function openAssetSource(
  projectRoot: string,
  row: AssetRow,
  editor: unknown,
  runCommand?: EditorCommandRunner,
): Promise<void> {
  if (!row.source) throw new Error('No source location is available.');
  const file = await realpath(resolve(projectRoot, row.source.file));
  const root = await assetSourceRoot(await realpath(projectRoot), file);
  if (row.source.sha256 && sha256(await readBounded(file, 4 * 1024 * 1024)) !== row.source.sha256)
    throw new Error('Source changed since this snapshot; generate or import a fresh snapshot.');
  await openSourceInEditor(
    root,
    { file, line: row.source.line, column: row.source.column },
    editor,
    runCommand,
  );
}
