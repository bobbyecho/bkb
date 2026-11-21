import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { rendersActionSchema, renderSourceSelectionSchema } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';
import { resolveRenderSource } from './render-source';
import { openSourceInEditor } from './source-editor';
export function registerRendersIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  handle('bkb:renders', async (input) => {
    const action = rendersActionSchema.parse(input);
    if (action.operation === 'highlight' && action.highlight?.mode !== 'off') {
      const snapshot = await agent.request({ type: 'snapshot' });
      const target = snapshot.targets.find(
        (target) =>
          target.workspaceId === action.workspaceId &&
          target.id === action.targetId &&
          target.runtimeInstanceId === action.runtimeInstanceId,
      );
      if (!target?.binding || target.binding.deviceId !== target.deviceId)
        throw new Error('Verify device binding in Preview before enabling on-device highlights.');
    }
    return agent.request({ type: 'renders', action });
  });
  handle('bkb:render-source', async (input) => {
    const selection = renderSourceSelectionSchema.parse(input);
    const { project, source } = resolveRenderSource(
      await agent.request({ type: 'snapshot' }),
      selection,
    );
    await openSourceInEditor(project.root, source, await settings.editorFor(project.workspaceId));
  });
  window.once('closed', () => {
    ipcMain.removeHandler('bkb:renders');
    ipcMain.removeHandler('bkb:render-source');
  });
}
