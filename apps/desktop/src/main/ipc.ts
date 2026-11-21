import { registerLiveIpc } from './live-ipc';
import { registerPreviewIpc } from './preview-ipc';
import { registerRendersIpc } from './renders-ipc';
import { registerLogSourceIpc } from './log-source-ipc';
import { lanPairingActionSchema } from '@bkb/protocol';
import { refreshRequestSchema } from '@bkb/protocol';
import { registerCollectorIpc } from './collector-ipc';
import { registerImagesIpc } from './images-ipc';
import { registerAssetsIpc } from './assets-ipc';
import { registerAssetExplorerIpc } from './asset-explorer-ipc';
import { explorerActionSchema } from '@bkb/protocol/asset-explorer';
import { storageActionSchema } from '@bkb/protocol/storage-workbench';
import type { AssetsWorkbench } from '../../../../packages/agent/src/assets/workbench';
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
  assets: AssetsWorkbench,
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
  registerLogSourceIpc(handle, agent, settings);
  handle('bkb:refresh', (input) =>
    agent.request({ type: 'refresh', request: refreshRequestSchema.parse(input) }),
  );
  handle('bkb:lan-pairing', (input) =>
    agent.request({ type: 'lan-pairing', action: lanPairingActionSchema.parse(input) }),
  );
  handle('bkb:snapshot', () => agent.request({ type: 'snapshot' }));
  handle('bkb:storage', (input) => agent.requestStorage(storageActionSchema.parse(input)));
  handle('bkb:asset-explorer', (input) =>
    agent.requestAssetExplorer(explorerActionSchema.parse(input)),
  );
  registerCollectorIpc(handle, window, agent);
  registerNavigationIpc(handle, window, settings);
  registerImagesIpc(handle, window, agent, settings);
  registerAssetsIpc(handle, window, assets, settings);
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
    await assets.removeWorkspace(projectId);
    return agent.request({ type: 'remove-project', projectId });
  });
  handle('bkb:refresh-devices', () => agent.request({ type: 'refresh-devices' }));
  handle('bkb:metro-process', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), action: z.enum(['start', 'stop']) })
      .strict()
      .parse(input);
    return agent.request({ type: 'metro-process', ...fields });
  });
  handle('bkb:pairing-file', (input) => {
    const fields = z
      .object({ projectId: z.string().min(1).max(256), action: z.enum(['write', 'ignore']) })
      .strict()
      .parse(input);
    return agent.request({ type: 'pairing-file', ...fields });
  });
  for (const type of ['add-metro', 'remove-metro'] as const) {
    handle(`bkb:${type}`, (input) => {
      const fields = z
        .object({ projectId: z.string().min(1).max(256), endpoint: z.url().max(2048) })
        .strict()
        .parse(input);
      return agent.request({ type, ...fields });
    });
  }
  handle('bkb:copy', (input) =>
    clipboard.writeText(
      z
        .string()
        .max(1024 * 1024)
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
      'add-project',
      'remove-project',
      'refresh-devices',
      'pairing-file',
      'metro-process',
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
