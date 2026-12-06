import { registerProjectIpc } from './project-ipc';
import { registerLiveIpc } from './live-ipc';
import { registerPreviewIpc } from './preview-ipc';
import { registerPluginSourceIpc } from './plugin-source-ipc';
import { registerRendersIpc } from './renders-ipc';
import { registerLogSourceIpc } from './log-source-ipc';
import {
  lanPairingActionSchema,
  networkBodyLimitSchema,
  networkBodyRequestSchema,
  pluginActionSchema,
  sqliteFileActionSchema,
} from '@bkb/protocol';
import { refreshRequestSchema } from '@bkb/protocol';
import { registerCollectorIpc } from './collector-ipc';
import { registerAssetExplorerIpc } from './asset-explorer-ipc';
import { explorerActionSchema } from '@bkb/protocol/asset-explorer';
import { storageActionSchema } from '@bkb/protocol/storage-workbench';
import { clipboard, dialog, ipcMain } from 'electron';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import type { AgentClient } from './agent-client';
import type { NavigationSettingsStore } from './navigation-settings';
import { registerNavigationIpc } from './navigation-ipc';

function assertSender(event: IpcMainInvokeEvent, window: BrowserWindow): void {
  if (
    event.sender !== window.webContents ||
    event.senderFrame !== window.webContents.mainFrame ||
    !event.senderFrame.url.startsWith('bkb://app/')
  )
    throw new Error('Untrusted IPC sender.');
}

export function registerIpc(
  window: BrowserWindow,
  agent: AgentClient,
  settings: NavigationSettingsStore,
): void {
  const handle = (channel: string, operation: (input: unknown) => unknown): void => {
    ipcMain.handle(channel, (event, input: unknown) => {
      assertSender(event, window);
      return operation(input);
    });
  };
  registerPreviewIpc(handle, window, agent, settings);
  registerLiveIpc(handle, window, agent);
  registerRendersIpc(handle, window, agent, settings);
  registerPluginSourceIpc(handle, window, agent, settings);
  registerLogSourceIpc(handle, agent, settings);
  handle('bkb:refresh', (input) =>
    agent.request({ type: 'refresh', request: refreshRequestSchema.parse(input) }),
  );
  handle('bkb:lan-pairing', (input) =>
    agent.request({ type: 'lan-pairing', action: lanPairingActionSchema.parse(input) }),
  );
  handle('bkb:snapshot', () => agent.request({ type: 'snapshot' }));
  // The stopped screen: why the agent stopped, and Restart, which starts a new one.
  handle('bkb:agent-stopped', () => agent.stoppedBecause() ?? null);
  handle('bkb:restart-agent', async () => {
    await agent.restart();
    return agent.request({ type: 'snapshot' });
  });
  handle('bkb:storage', (input) => agent.requestStorage(storageActionSchema.parse(input)));
  handle('bkb:plugin', (input) => agent.requestPlugin(pluginActionSchema.parse(input)));
  handle('bkb:sqlite-files', (input) =>
    agent.requestSqliteFiles(sqliteFileActionSchema.parse(input)),
  );
  handle('bkb:network-body', (input) =>
    agent.requestNetworkBody(networkBodyRequestSchema.parse(input)),
  );
  handle('bkb:network-body-limit', (input) =>
    agent.request({ type: 'network-body-limit', megabytes: networkBodyLimitSchema.parse(input) }),
  );
  handle('bkb:asset-explorer', (input) =>
    agent.requestAssetExplorer(explorerActionSchema.parse(input)),
  );
  registerCollectorIpc(handle, window, agent);
  registerNavigationIpc(handle, window, settings);
  registerAssetExplorerIpc(handle, window, agent, settings);
  handle('bkb:add-project', async () => {
    const result = await dialog.showOpenDialog(window, {
      title: 'Connect a React Native or Expo application',
      properties: ['openDirectory'],
    });
    const root = result.filePaths[0];
    return !result.canceled && root ? agent.request({ type: 'add-project', root }) : null;
  });
  handle('bkb:remove-project', async (input) => {
    const projectId = z.string().min(1).max(256).parse(input);
    return agent.request({ type: 'remove-project', projectId });
  });
  handle('bkb:refresh-devices', () => agent.request({ type: 'refresh-devices' }));
  registerProjectIpc(handle, agent);
  for (const type of ['add-metro', 'remove-metro'] as const) {
    handle(`bkb:${type}`, (input) => {
      const fields = z
        .object({ projectId: z.string().min(1).max(256), endpoint: z.url().max(2048) })
        .strict()
        .parse(input);
      return agent.request({ type, ...fields });
    });
  }
  // Full network bodies are copied whole; the largest body store setting is 500 MB.
  handle('bkb:copy', (input) =>
    clipboard.writeText(
      z
        .string()
        .max(512 * 1024 * 1024)
        .parse(input),
    ),
  );
  removeWindowHandlers(window);
}

function removeWindowHandlers(window: BrowserWindow): void {
  window.once('closed', () => {
    for (const name of [
      'snapshot',
      'log-source',
      'project-editor',
      'open-log-source',
      'lan-pairing',
      'refresh',
      'asset-explorer',
      'storage',
      'network-body',
      'network-body-limit',
      'add-project',
      'remove-project',
      'refresh-devices',
      'pairing-file',
      'metro-process',
      'scan-metro',
      'stop-metro',
      'move-metro-port',
      'launch-app',
      'reset-metro',
      'capture-pause',
      'build-app',
      'project-settings',
      'approve-preflight',
      'reject-preflight',
      'run-preflight',
      'config-text',
      'write-config',
      'add-metro',
      'remove-metro',
      'copy',
      'navigation-settings',
      'save-navigation-settings',
      'shortcut-capture',
      'choose-editor-executable',
    ])
      ipcMain.removeHandler(`bkb:${name}`);
  });
}
