import type { InspectionFrame, InspectionPoint } from './inspector';
import type { RenderSession, RendersAction, RenderSourceSelection } from './renders';
import type { InspectorResult } from './inspector';
import type { PreviewRequest, PreviewFrame } from './preview';
import type { LogSourceRequest, LogSourceResult } from './log-source';
import type { EventRetention } from './event-retention';
import type { LanPairingAction, LanPairingSession, LanInterface } from './pairing';
import type { IdentityRegistry } from './identity';
import type { RefreshRequest } from './refresh';
import type {
  NativeBinding,
  NativeSession,
  NativeAction,
  EventScope,
  MetroOutput,
  TargetCapabilities,
} from './native';
import type { AssetExplorerApi } from './asset-explorer';
import type { StorageAction, StorageResult } from './storage-workbench';
import type { PluginCapability } from './plugin-channels';
import type { PluginAction, PluginResult } from './plugin-control';
import type { PluginSourceSelection } from './plugin-source-selection';
import type { SqliteFileAction, SqliteFilesState } from './sqlite-files';
import type { SqliteResult } from './sqlite-provider';
import type { NetworkBodyReply, NetworkBodyRequest } from './network-bodies';
import type { SdkEvent, RuntimeMetadata } from './wire';
import type { BuildSettings, ProjectSettings } from './project-settings';
import type { NavigationPreferences, NavigationSettingsState } from './navigation';

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  root: string;
  framework: 'react-native' | 'expo';
  reactNativeVersion: string;
  expoVersion?: string | undefined;
  token: string;
  metroEndpoints: string[];
  // What one action reads from the project file (see the agent's `withFileSettings`). Never
  // saved with the project.
  build?: BuildSettings | undefined;
  preflight?: string[] | undefined;
  // What the owner approved of bkb.config.json, kept in BKB's data (see the agent's
  // `config-approval.ts`). `preflightApproval` is the hash an earlier version kept.
  configApproval?: ConfigApproval | undefined;
  preflightApproval?: string | undefined;
  // BKB's own choices for this project, kept in its data and never in bkb.config.json: the
  // Metro port, and the listener address when it is not the default one.
  metroPort?: number | undefined;
  listenerEndpoint?: string | undefined;
}

export interface Device {
  id: string;
  name: string;
  platform: 'android' | 'ios';
  kind: 'emulator' | 'simulator' | 'physical';
  status: 'connected' | 'disconnected' | 'unauthorized';
  osVersion?: string | undefined;
}

export interface Target {
  inspectorInstanceId?: string | undefined;
  connectionGeneration?: string | undefined;
  capabilityVersion?: 1 | undefined;
  runtimeMetadata?: RuntimeMetadata | undefined;
  id: string;
  projectId: string;
  workspaceId: string;
  runtimeInstanceId: string;
  appId: string;
  name: string;
  kind?: 'runtime' | 'bundler' | undefined;
  capabilities?: TargetCapabilities | undefined;
  binding?: NativeBinding | undefined;
  source: 'sdk' | 'metro';
  status: 'connected' | 'disconnected';
  deviceId?: string | undefined;
  metroEndpoint?: string | undefined;
  // scheme://host:port the runtime loaded its bundle from (SDK runtimes, development only).
  bundleOrigin?: string | undefined;
}

export interface RuntimeDrops {
  workspaceId: string;
  targetId: string;
  runtimeInstanceId: string;
  total: number;
  plugins?: Partial<Record<PluginCapability, number>> | undefined;
}

export interface LogEvent extends SdkEvent {
  metroEndpoint?: string | undefined;
  deviceId?: string | undefined;
  processId?: number | undefined;
  projectId: string;
  workspaceId: string;
  targetId: string;
  runtimeInstanceId: string;
  source: 'sdk' | 'runtime' | 'native' | 'metro';
}

export interface AgentSnapshot {
  // Layers whose capture the developer paused: their incoming events are dropped.
  capturePaused?: { workspaceId: string; layer: 'console' | 'network' }[] | undefined;
  // What each app threw away before sending, so a list with gaps can say so.
  clientDrops?: RuntimeDrops[] | undefined;
  renders?: RenderSession[] | undefined;
  lanPairings?: LanPairingSession[] | undefined;
  lanInterfaces?: LanInterface[] | undefined;
  registry?: IdentityRegistry | undefined;
  protocolVersion: number;
  status: 'ready';
  endpoint: string;
  projects: Project[];
  devices: Device[];
  targets: Target[];
  events: LogEvent[];
  eventRetention?: EventRetention[] | undefined;
  notices: string[];
  droppedEvents: number;
  nativeLogs?: NativeSession[] | undefined;
  metroOutputs?: MetroOutput[] | undefined;
  pairingFiles?: PairingFileState[] | undefined;
  metroProcesses?: MetroProcessState[] | undefined;
  metroServers?: MetroServer[] | undefined;
  appBuilds?: AppBuildState[] | undefined;
  // Database files the SQLite tool lists for each app while it is open.
  sqliteFiles?: SqliteFilesState[] | undefined;
  // Resolved device tool paths; absent entries were not found.
  tools?: { adb?: string | undefined; xcrun?: string | undefined } | undefined;
}

export interface ConfigApproval {
  // The hash of the approved preflight commands, and the git HEAD they were approved at.
  hash: string;
  head?: string | undefined;
  // The approved bkb.config.json, formatted. Actions use it after the owner rejects a change.
  config: string;
  // The hash of preflight commands the owner rejected.
  rejected?: string | undefined;
}

export interface PairingFileState {
  workspaceId: string;
  status: 'current' | 'needs-app-id' | 'outdated' | 'missing' | 'foreign' | 'invalid';
  // For `invalid`: the one-line reason, "bkb.config.json is invalid · line 3: ...".
  problem?: string | undefined;
  // The project name the file holds.
  name?: string | undefined;
  android?: { id: string; variant: string } | undefined;
  ios?: { id: string; scheme?: string | undefined; configuration: string } | undefined;
  migrated?: boolean | undefined;
  metroPort?: number | undefined;
  // Whether the port is BKB's own choice or an override the file names.
  metroPortSource?: 'bkb' | 'file' | undefined;
  env?: Record<string, string> | undefined;
  // The preflight commands the file holds.
  preflight?: string[] | undefined;
  // Whether the owner approved what the file holds. `pending` waits for a decision, `rejected`
  // keeps actions on the last approved copy. `diff` is that copy and the file, both formatted.
  approval?: 'approved' | 'pending' | 'rejected' | undefined;
  diff?: { before: string; after: string } | undefined;
  // The listener address the file overrides, when it does.
  connectionEndpoint?: string | undefined;
}

export interface DesktopApi {
  renders(action: RendersAction): Promise<AgentSnapshot>;
  openRenderSource(selection: RenderSourceSelection): Promise<void>;
  // Opens the code behind a retained plugin event (a store update or a query row) in the editor.
  openPluginSource(selection: PluginSourceSelection): Promise<void>;
  prepareInspection(request: PreviewRequest): Promise<InspectionFrame>;
  inspectPoint(point: InspectionPoint): Promise<InspectorResult>;
  openInspectorSource(id: string): Promise<void>;
  openInspectorAt(point: InspectionPoint): Promise<void>;
  closeInspection(): Promise<void>;
  startLive(request: PreviewRequest, width: number): Promise<LiveStart>;
  // A view-only mirror of a connected device, available before an app is bound to it.
  // Upgrades the running mirror to an interactive session once an app is bound.
  bindLive(request: PreviewRequest, width: number): Promise<LiveStart>;
  startLiveMirror(deviceId: string, width: number): Promise<LiveStart>;
  // Frames of the running mirror are pushed while subscribed; the returned function unsubscribes.
  onLiveFrame(callback: (frame: LiveFrame) => void): () => void;
  liveInput(input: LiveInput): Promise<void>;
  resizeLive(width: number): Promise<void>;
  stopLive(): Promise<void>;
  startLiveInspection(
    request: PreviewRequest,
  ): Promise<{ id: string; width: number; height: number }>;
  hoverInspection(point: InspectionPoint): Promise<LiveHover | null>;
  startPreview(request: PreviewRequest): Promise<string>;
  previewFrame(sessionId: string): Promise<PreviewFrame>;
  stopPreview(sessionId: string): Promise<void>;
  saveProjectEditor(
    workspaceId: string,
    editor: NavigationPreferences['editor'] | null,
  ): Promise<void>;
  inspectLogSource(request: LogSourceRequest): Promise<LogSourceResult>;
  openLogSource(id: string): Promise<void>;
  lanPairing(action: LanPairingAction): Promise<AgentSnapshot>;
  refresh(request: RefreshRequest): Promise<AgentSnapshot>;
  onRefreshShortcut(callback: () => void): () => void;
  onEvents(callback: () => void): () => void;
  nativeAction(input: NativeAction): Promise<AgentSnapshot>;
  clearEvents(input: EventScope): Promise<AgentSnapshot>;
  setCapturePaused(
    workspaceId: string,
    layer: 'console' | 'network',
    paused: boolean,
  ): Promise<AgentSnapshot>;
  attachMetroOutput(workspaceId: string, endpoint: string): Promise<AgentSnapshot | null>;
  detachMetroOutput(workspaceId: string, endpoint: string): Promise<AgentSnapshot>;
  storage(action: StorageAction): Promise<StorageResult>;
  // Asks a plugin in the selected app to do something (refetch a query, read its data).
  pluginRequest(action: PluginAction): Promise<PluginResult>;
  // The SQLite file fallback: watch an app's sandbox, read a copied database, clear the copies.
  sqliteFiles(action: SqliteFileAction): Promise<SqliteResult | null>;
  assetExplorer: AssetExplorerApi;
  getNavigationSettings(): Promise<NavigationSettingsState>;
  saveNavigationSettings(preferences: NavigationPreferences): Promise<NavigationPreferences>;
  chooseEditorExecutable(): Promise<string | null>;
  setShortcutCapture(owner: string, enabled: boolean): Promise<void>;
  snapshot(): Promise<AgentSnapshot>;
  // Why the local agent stopped (its exit code and last output), or null while it runs.
  agentStopped(): Promise<{ exitCode: number | null; log: string } | null>;
  // Starts the local agent again after it stopped, and answers with its first snapshot.
  restartAgent(): Promise<AgentSnapshot>;
  addProject(): Promise<AgentSnapshot | null>;
  removeProject(projectId: string): Promise<AgentSnapshot>;
  refreshDevices(): Promise<AgentSnapshot>;
  addMetro(projectId: string, endpoint: string): Promise<AgentSnapshot>;
  removeMetro(projectId: string, endpoint: string): Promise<AgentSnapshot>;
  pairingFile(projectId: string, action: 'write' | 'read'): Promise<AgentSnapshot>;
  metroProcess(projectId: string, action: 'start' | 'stop' | 'restart'): Promise<AgentSnapshot>;
  scanMetro(): Promise<AgentSnapshot>;
  stopMetro(port: number, force: boolean, pid?: number): Promise<AgentSnapshot>;
  moveMetroPort(projectId: string): Promise<AgentSnapshot>;
  releaseMetroPort(projectId: string): Promise<AgentSnapshot>;
  launchApp(projectId: string, deviceId: string): Promise<AgentSnapshot>;
  resetMetro(projectId: string, deviceId: string): Promise<AgentSnapshot>;
  buildApp(projectId: string, deviceId: string, rebuild: boolean): Promise<AgentSnapshot>;
  saveProjectSettings(projectId: string, settings: ProjectSettings): Promise<AgentSnapshot>;
  approvePreflight(projectId: string, steps: string[]): Promise<AgentSnapshot>;
  rejectPreflight(projectId: string, steps: string[]): Promise<AgentSnapshot>;
  runPreflight(projectId: string): Promise<AgentSnapshot>;
  // The text of the project's bkb.config.json as it is on disk; empty when there is no file.
  configText(projectId: string): Promise<string>;
  // Writes the owner's text to bkb.config.json when it passes the schema, and approves it.
  writeConfig(projectId: string, text: string): Promise<AgentSnapshot>;
  // A part of a full network body the agent keeps; see network-bodies.ts.
  networkBody(request: NetworkBodyRequest): Promise<NetworkBodyReply>;
  setNetworkBodyLimit(megabytes: number): Promise<AgentSnapshot>;
  copyText(text: string): Promise<void>;
}

// input=false: view-only mirror (Simulator); Inspect still works through the SDK.
export type LiveStart = { available: true; input: boolean } | { available: false; reason: string };
export interface LiveVideoPacket {
  key: boolean;
  config: boolean;
  data: Uint8Array;
}
// Emulator frames arrive as scaled RGBA; physical Android as ordered H.264 packets.
export type LiveFrame =
  | { kind: 'rgba'; sequence: number; width: number; height: number; data: Uint8Array }
  | { kind: 'jpeg'; sequence: number; width: number; height: number; data: Uint8Array }
  | { kind: 'h264'; sequence: number; width: number; height: number; packets: LiveVideoPacket[] };
export type LiveButton = 'back' | 'home' | 'recents' | 'drawer';
export type LiveInput =
  | { type: 'touch'; x: number; y: number; pressure: 0 | 1 }
  | { type: 'key'; key: string }
  | { type: 'button'; button: LiveButton };
export interface LiveHover {
  name: string;
  bounds: { x: number; y: number; width: number; height: number };
}

// Metro for a project: started by BKB, already running on the port (external), or ended.
export interface MetroProcessState {
  workspaceId: string;
  port: number;
  status: 'starting' | 'running' | 'external' | 'stopped' | 'error';
  node?: string | undefined;
  message?: string | undefined;
  pid?: number | undefined;
  command?: string | undefined;
}

// A Metro on this machine: see metroServerSchema for what each field means.
export interface MetroServer {
  port: number;
  endpoint: string;
  workspaceId?: string | undefined;
  projectRoot?: string | undefined;
  origin: 'bkb' | 'external' | 'unregistered';
  status: 'starting' | 'running' | 'not-running' | 'error' | 'occupied';
  pid?: number | undefined;
  command?: string | undefined;
  node?: string | undefined;
  message?: string | undefined;
  reservedBy?: string | undefined;
  saved?: boolean | undefined;
  occupant?: { name: string; pid: number } | undefined;
  canStop?: boolean | undefined;
  stopStalled?: boolean | undefined;
  devices?: string[] | undefined;
}

// Build & install for a project; `installed` means the build finished and BKB opened the app.
export interface AppBuildState {
  workspaceId: string;
  deviceId: string;
  status: 'building' | 'installed' | 'failed';
  message?: string | undefined;
}
