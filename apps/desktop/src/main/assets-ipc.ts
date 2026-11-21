import { dialog, ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import { assetGenerateSchema, assetQuerySchema } from '@bkb/protocol/assets-workbench';
import type { AssetsWorkbench } from '../../../../packages/agent/src/assets/workbench';
import type { NavigationSettingsStore } from './navigation-settings';
import { openAssetSource } from './assets-source';

type Handle = (channel: string, operation: (input: unknown) => unknown) => void;
const id = z.string().min(1).max(256);
export function registerAssetsIpc(
  handle: Handle,
  window: BrowserWindow,
  assets: AssetsWorkbench,
  settings: NavigationSettingsStore,
): void {
  handle('bkb:assets-state', (input) => assets.state(id.parse(input)));
  handle('bkb:assets-preview', (input) => assets.preview(assetGenerateSchema.parse(input)));
  handle('bkb:assets-generate', (input) => assets.generate(assetGenerateSchema.parse(input)));
  handle('bkb:assets-page', (input) => assets.page(assetQuerySchema.parse(input)));
  handle('bkb:assets-node', async () => {
    const selection = await dialog.showOpenDialog(window, {
      title: 'Choose the project Node executable',
      properties: ['openFile'],
    });
    return selection.canceled ? null : (selection.filePaths[0] ?? null);
  });
  handle('bkb:assets-import', async (input) => {
    const workspaceId = id.parse(input);
    await assets.state(workspaceId);
    const selection = await dialog.showOpenDialog(window, {
      title: 'Import bkb-assets.json',
      filters: [{ name: 'Artifact manifest', extensions: ['json'] }],
      properties: ['openFile'],
    });
    const filename = selection.filePaths[0];
    return selection.canceled || !filename ? null : assets.import(workspaceId, filename);
  });
  handle('bkb:assets-cancel', (input) => {
    const request = z.strictObject({ workspaceId: id, jobId: id }).parse(input);
    return assets.cancel(request.workspaceId, request.jobId);
  });
  handle('bkb:assets-forget', (input) => {
    const request = z.strictObject({ workspaceId: id, snapshotId: id }).parse(input);
    return assets.forget(request.workspaceId, request.snapshotId);
  });
  handle('bkb:assets-source', async (input) => {
    const request = z.strictObject({ workspaceId: id, snapshotId: id, rowId: id }).parse(input);
    const { project, row } = await assets.source(
      request.workspaceId,
      request.snapshotId,
      request.rowId,
    );
    await openAssetSource(project.root, row, await settings.editorFor(project.workspaceId));
  });
  window.once('closed', () => {
    for (const suffix of [
      'state',
      'preview',
      'generate',
      'page',
      'node',
      'import',
      'cancel',
      'forget',
      'source',
    ])
      ipcMain.removeHandler('bkb:assets-' + suffix);
    void assets.close();
  });
}
