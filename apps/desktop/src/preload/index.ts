import { inspectionFrameSchema, inspectorResultSchema, pluginResultSchema } from '@bkb/protocol';
import { sqliteResultSchema } from '@bkb/protocol/diagnostics';
import { previewFrameSchema } from '@bkb/protocol';
import { logSourceResultSchema } from '@bkb/protocol';
import { explorerResultSchema, explorerPreviewSchema } from '@bkb/protocol/asset-explorer';
import { storageResultSchema } from '@bkb/protocol/storage-workbench';
import { contextBridge, ipcRenderer } from 'electron';
import { z } from 'zod';
import {
  networkBodyReplySchema,
  snapshotSchema,
  navigationPreferencesSchema,
  navigationSettingsStateSchema,
} from '@bkb/protocol';
import type { AgentSnapshot, DesktopApi } from '@bkb/protocol';

const size = z.number().int().min(1).max(8192);
const liveStartSchema = z.union([
  z.strictObject({ available: z.literal(true), input: z.boolean() }),
  z.strictObject({ available: z.literal(false), reason: z.string().max(512) }),
]);
const liveFrameSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('jpeg'),
    sequence: z.number().int().positive(),
    width: size,
    height: size,
    data: z.instanceof(Uint8Array),
  }),
  z.strictObject({
    kind: z.literal('rgba'),
    sequence: z.number().int().positive(),
    width: size,
    height: size,
    data: z.instanceof(Uint8Array),
  }),
  z.strictObject({
    kind: z.literal('h264'),
    sequence: z.number().int().positive(),
    width: size,
    height: size,
    packets: z
      .array(
        z.strictObject({ key: z.boolean(), config: z.boolean(), data: z.instanceof(Uint8Array) }),
      )
      .max(512),
  }),
]);
const liveInspectionSchema = z.strictObject({ id: z.uuid(), width: size, height: size });
const agentStoppedSchema = z
  .strictObject({ exitCode: z.number().int().nullable(), log: z.string().max(8000) })
  .nullable();

const unit = z.number().finite();
const liveHoverSchema = z.strictObject({
  name: z.string().max(128),
  bounds: z.strictObject({ x: unit, y: unit, width: unit, height: unit }),
});

async function snapshot(channel: string, input?: unknown): Promise<AgentSnapshot> {
  const response: unknown = await ipcRenderer.invoke(channel, input);
  return snapshotSchema.parse(response);
}

async function addProject(): Promise<AgentSnapshot | null> {
  const response: unknown = await ipcRenderer.invoke('bkb:add-project');
  return response === null ? null : snapshotSchema.parse(response);
}

const api: DesktopApi = {
  renders: (action) => snapshot('bkb:renders', action),
  openRenderSource: async (selection) => {
    await ipcRenderer.invoke('bkb:render-source', selection);
  },
  openPluginSource: async (selection) => {
    await ipcRenderer.invoke('bkb:plugin-source', selection);
  },
  prepareInspection: async (request) =>
    inspectionFrameSchema.parse(await ipcRenderer.invoke('bkb:inspection-prepare', request)),
  inspectPoint: async (point) =>
    inspectorResultSchema.parse(await ipcRenderer.invoke('bkb:inspection-select', point)),
  openInspectorSource: async (id) => {
    await ipcRenderer.invoke('bkb:inspection-source', id);
  },
  openInspectorAt: async (point) => {
    await ipcRenderer.invoke('bkb:inspection-open', point);
  },
  closeInspection: async () => {
    await ipcRenderer.invoke('bkb:inspection-close');
  },
  startLive: async (request, width) =>
    liveStartSchema.parse(await ipcRenderer.invoke('bkb:live-start', { scope: request, width })),
  bindLive: async (request, width) =>
    liveStartSchema.parse(await ipcRenderer.invoke('bkb:live-bind', { scope: request, width })),
  startLiveMirror: async (deviceId, width) =>
    liveStartSchema.parse(await ipcRenderer.invoke('bkb:live-mirror', { deviceId, width })),
  onLiveFrame: (callback) => {
    const listener = (_event: unknown, raw: unknown): void => {
      const frame = liveFrameSchema.safeParse(raw);
      if (frame.success) callback(frame.data);
      ipcRenderer.send('bkb:live-ack');
    };
    ipcRenderer.on('bkb:live-frame', listener);
    ipcRenderer.send('bkb:live-subscribe');
    return () => {
      ipcRenderer.removeListener('bkb:live-frame', listener);
      ipcRenderer.send('bkb:live-unsubscribe');
    };
  },
  liveInput: async (input) => {
    await ipcRenderer.invoke('bkb:live-input', input);
  },
  resizeLive: async (width) => {
    await ipcRenderer.invoke('bkb:live-resize', width);
  },
  stopLive: async () => {
    await ipcRenderer.invoke('bkb:live-stop');
  },
  startLiveInspection: async (request) =>
    liveInspectionSchema.parse(await ipcRenderer.invoke('bkb:inspection-live', request)),
  hoverInspection: async (point) =>
    liveHoverSchema.nullable().parse(await ipcRenderer.invoke('bkb:inspection-hover', point)),
  startPreview: async (request) =>
    z.uuid().parse(await ipcRenderer.invoke('bkb:preview-start', request)),
  previewFrame: async (id) =>
    previewFrameSchema.parse(await ipcRenderer.invoke('bkb:preview-frame', id)),
  stopPreview: async (id) => {
    await ipcRenderer.invoke('bkb:preview-stop', id);
  },
  saveProjectEditor: async (workspaceId, editor) => {
    await ipcRenderer.invoke('bkb:project-editor', { workspaceId, editor });
  },
  inspectLogSource: async (input) =>
    logSourceResultSchema.parse(await ipcRenderer.invoke('bkb:log-source', input)),
  openLogSource: async (id) => {
    await ipcRenderer.invoke('bkb:open-log-source', id);
  },
  lanPairing: (action) => snapshot('bkb:lan-pairing', action),
  refresh: (request) => snapshot('bkb:refresh', request),
  onRefreshShortcut: (callback) => {
    const listener = (): void => callback();
    ipcRenderer.on('bkb:refresh-shortcut', listener);
    return () => {
      ipcRenderer.removeListener('bkb:refresh-shortcut', listener);
    };
  },
  onEvents: (callback) => {
    const listener = (): void => callback();
    ipcRenderer.on('bkb:events', listener);
    return () => {
      ipcRenderer.removeListener('bkb:events', listener);
    };
  },
  nativeAction: (input) => snapshot('bkb:native-action', input),
  clearEvents: (input) => snapshot('bkb:clear-events', input),
  setCapturePaused: (workspaceId, layer, paused) =>
    snapshot('bkb:capture-pause', { workspaceId, layer, paused }),
  attachMetroOutput: async (workspaceId, endpoint) => {
    const value: unknown = await ipcRenderer.invoke('bkb:attach-metro-output', {
      workspaceId,
      endpoint,
    });
    return value === null ? null : snapshotSchema.parse(value);
  },
  detachMetroOutput: (workspaceId, endpoint) =>
    snapshot('bkb:detach-metro-output', { workspaceId, endpoint }),
  storage: async (action) =>
    storageResultSchema.parse(await ipcRenderer.invoke('bkb:storage', action)),
  pluginRequest: async (action) =>
    pluginResultSchema.parse(await ipcRenderer.invoke('bkb:plugin', action)),
  sqliteFiles: async (action) =>
    sqliteResultSchema.nullable().parse(await ipcRenderer.invoke('bkb:sqlite-files', action)),
  assetExplorer: {
    entry: async (workspaceId) =>
      z
        .string()
        .min(1)
        .max(512)
        .parse(await ipcRenderer.invoke('bkb:asset-entry', workspaceId)),
    preview: async (input) =>
      explorerPreviewSchema.parse(await ipcRenderer.invoke('bkb:asset-file-preview', input)),
    openSource: async (input) => {
      await ipcRenderer.invoke('bkb:asset-file-source', input);
    },
    request: async (action) =>
      explorerResultSchema.parse(await ipcRenderer.invoke('bkb:asset-explorer', action)),
  },
  getNavigationSettings: async () =>
    navigationSettingsStateSchema.parse(await ipcRenderer.invoke('bkb:navigation-settings')),
  saveNavigationSettings: async (preferences) =>
    navigationPreferencesSchema.parse(
      await ipcRenderer.invoke('bkb:save-navigation-settings', preferences),
    ),
  chooseEditorExecutable: async () =>
    z
      .string()
      .max(4096)
      .nullable()
      .parse(await ipcRenderer.invoke('bkb:choose-editor-executable')),
  setShortcutCapture: async (owner, enabled) => {
    await ipcRenderer.invoke('bkb:shortcut-capture', { owner, enabled });
  },
  snapshot: () => snapshot('bkb:snapshot'),
  agentStopped: async () => agentStoppedSchema.parse(await ipcRenderer.invoke('bkb:agent-stopped')),
  restartAgent: () => snapshot('bkb:restart-agent'),
  addProject,
  removeProject: (workspaceId) => snapshot('bkb:remove-project', workspaceId),
  refreshDevices: () => snapshot('bkb:refresh-devices'),
  addMetro: (workspaceId, endpoint) =>
    snapshot('bkb:add-metro', { projectId: workspaceId, endpoint }),
  resetMetro: (workspaceId, deviceId) =>
    snapshot('bkb:reset-metro', { projectId: workspaceId, deviceId }),
  launchApp: (workspaceId, deviceId) =>
    snapshot('bkb:launch-app', { projectId: workspaceId, deviceId }),
  buildApp: (workspaceId, deviceId, rebuild) =>
    snapshot('bkb:build-app', { projectId: workspaceId, deviceId, rebuild }),
  saveProjectSettings: (workspaceId, settings) =>
    snapshot('bkb:project-settings', { projectId: workspaceId, settings }),
  approvePreflight: (workspaceId, steps) =>
    snapshot('bkb:approve-preflight', { projectId: workspaceId, steps }),
  rejectPreflight: (workspaceId, steps) =>
    snapshot('bkb:reject-preflight', { projectId: workspaceId, steps }),
  configText: async (workspaceId) => {
    const text: unknown = await ipcRenderer.invoke('bkb:config-text', { projectId: workspaceId });
    return typeof text === 'string' ? text : '';
  },
  writeConfig: (workspaceId, text) =>
    snapshot('bkb:write-config', { projectId: workspaceId, text }),
  runPreflight: (workspaceId) => snapshot('bkb:run-preflight', { projectId: workspaceId }),
  metroProcess: (workspaceId, action) =>
    snapshot('bkb:metro-process', { projectId: workspaceId, action }),
  scanMetro: () => snapshot('bkb:scan-metro'),
  stopMetro: (port, force, pid) =>
    snapshot('bkb:stop-metro', pid ? { port, force, pid } : { port, force }),
  moveMetroPort: (workspaceId) => snapshot('bkb:move-metro-port', { projectId: workspaceId }),
  releaseMetroPort: (workspaceId) => snapshot('bkb:release-metro-port', { projectId: workspaceId }),
  pairingFile: (workspaceId, action) =>
    snapshot('bkb:pairing-file', { projectId: workspaceId, action }),
  removeMetro: (workspaceId, endpoint) =>
    snapshot('bkb:remove-metro', { projectId: workspaceId, endpoint }),
  networkBody: async (request) =>
    networkBodyReplySchema.parse(await ipcRenderer.invoke('bkb:network-body', request)),
  setNetworkBodyLimit: (megabytes) => snapshot('bkb:network-body-limit', megabytes),
  copyText: async (text) => {
    await ipcRenderer.invoke('bkb:copy', text);
  },
};
contextBridge.exposeInMainWorld('bkb', api);
