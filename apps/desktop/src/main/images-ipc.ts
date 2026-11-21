import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { z } from 'zod';
import { imageActionSchema, imageSelectionSchema } from '@bkb/protocol/images-workbench';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';
import { openSourceInEditor } from './source-editor';

export function registerImagesIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  handle('bkb:images-action', (input) =>
    agent.request({ type: 'images', ...imageActionSchema.parse(input) }),
  );
  handle('bkb:images-source', async (input) => {
    const selection = imageSelectionSchema
      .extend({ loadId: z.string().min(1).max(256) })
      .parse(input);
    const snapshot = await agent.request({ type: 'snapshot' });
    const session = snapshot.images?.find(
      (entry) =>
        entry.scope.targetId === selection.targetId &&
        entry.provider.providerInstanceId === selection.providerInstanceId,
    );
    const load = session?.loads.find((entry) => entry.id === selection.loadId);
    const project = snapshot.projects.find(
      (entry) => entry.workspaceId === session?.scope.workspaceId,
    );
    if (!project || !load?.sourceLocation)
      throw new Error('This image source is no longer available.');
    await openSourceInEditor(
      project.root,
      load.sourceLocation,
      await settings.editorFor(project.workspaceId),
    );
  });
  window.once('closed', () => {
    ipcMain.removeHandler('bkb:images-action');
    ipcMain.removeHandler('bkb:images-source');
  });
}
