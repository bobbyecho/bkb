import { ipcRenderer } from 'electron';
import { z } from 'zod';
import { assetStateSchema, assetPageSchema } from '@bkb/protocol/assets-workbench';
import type { AssetsWorkbenchApi } from '@bkb/protocol/assets-workbench';
const identifier = z.string().min(1).max(256);
export const assetsApi: AssetsWorkbenchApi = {
  state: async (workspaceId) =>
    assetStateSchema.parse(await ipcRenderer.invoke('bkb:assets-state', workspaceId)),
  page: async (input) => assetPageSchema.parse(await ipcRenderer.invoke('bkb:assets-page', input)),
  preview: async (input) =>
    z
      .string()
      .max(16384)
      .parse(await ipcRenderer.invoke('bkb:assets-preview', input)),
  import: async (workspaceId) =>
    identifier.nullable().parse(await ipcRenderer.invoke('bkb:assets-import', workspaceId)),
  generate: async (input) =>
    identifier.parse(await ipcRenderer.invoke('bkb:assets-generate', input)),
  chooseNode: async () =>
    z
      .string()
      .max(4096)
      .nullable()
      .parse(await ipcRenderer.invoke('bkb:assets-node')),
  cancel: async (workspaceId, jobId) => {
    await ipcRenderer.invoke('bkb:assets-cancel', { workspaceId, jobId });
  },
  forget: async (workspaceId, snapshotId) => {
    await ipcRenderer.invoke('bkb:assets-forget', { workspaceId, snapshotId });
  },
  openSource: async (workspaceId, snapshotId, rowId) => {
    await ipcRenderer.invoke('bkb:assets-source', { workspaceId, snapshotId, rowId });
  },
};
