import { ipcMain } from 'electron';
import { z } from 'zod';
import { resolveAssetEntry } from '../../../../packages/agent/src/assets/discovery';
import type { BrowserWindow } from 'electron';
import { explorerFileRequestSchema } from '@bkb/protocol/asset-explorer';
import { readWorkspaceAsset } from '../../../../packages/agent/src/assets/authorization';
import { AssetPreviews } from './asset-previews';
import { runConfiguredEditor } from './source-editor';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';

export function registerAssetExplorerIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  const previews = new AssetPreviews(agent);
  handle('bkb:asset-entry', async (input) => {
    const workspaceId = z.string().min(1).max(256).parse(input);
    const state = await agent.request({ type: 'snapshot' });
    const project = state.projects.find((project) => project.workspaceId === workspaceId);
    if (!project) throw new Error('Select a registered project.');
    const entry = await resolveAssetEntry(project);
    const current = await agent.request({ type: 'snapshot' });
    if (
      !current.projects.some(
        (candidate) =>
          candidate.workspaceId === workspaceId &&
          candidate.root === project.root &&
          candidate.token === project.token,
      )
    )
      throw new Error('Project changed during asset discovery.');
    return entry;
  });
  handle('bkb:asset-file-preview', (input) =>
    previews.preview(explorerFileRequestSchema.parse(input)),
  );
  handle('bkb:asset-file-source', async (input) => {
    const request = explorerFileRequestSchema.parse(input);
    const result = await agent.requestAssetExplorer({ operation: 'file', ...request });
    if (!result.file) throw new Error('No authorized measured file is available.');
    const file = result.file;
    await readWorkspaceAsset(file.workspaceRoot, file.path, file.extension, { expected: file });
    await agent.requestAssetExplorer({ operation: 'file', ...request });
    await runConfiguredEditor(
      { file: file.path, line: 1, column: 1 },
      await settings.editorFor(request.workspaceId),
    );
  });
  window.once('closed', () => {
    previews.close();
    ipcMain.removeHandler('bkb:asset-entry');
    ipcMain.removeHandler('bkb:asset-file-preview');
    ipcMain.removeHandler('bkb:asset-file-source');
  });
}
