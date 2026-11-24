import { ipcMain } from 'electron';
import type { BrowserWindow } from 'electron';
import { pluginSourceSelectionSchema, resolvePluginSource } from '@bkb/protocol';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';
import { openSourceInEditor } from './source-editor';

// Opens the code behind a retained plugin event in the project's editor. The renderer names the
// event; the file comes from what the agent kept, and must lie inside the project.
export function registerPluginSourceIpc(
  handle: (channel: string, operation: (input: unknown) => unknown) => void,
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  handle('bkb:plugin-source', async (input) => {
    const selection = pluginSourceSelectionSchema.parse(input);
    const { project, source } = resolvePluginSource(
      await agent.request({ type: 'snapshot' }),
      selection,
    );
    await openSourceInEditor(project.root, source, await settings.editorFor(project.workspaceId));
  });
  window.once('closed', () => ipcMain.removeHandler('bkb:plugin-source'));
}
