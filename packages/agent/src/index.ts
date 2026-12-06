import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { RefreshService } from './refresh';
import { drainNativeStreams } from './native/platform';
import { NativeService } from './native/service';
import { MetroOutputService } from './metro-output';
import type {
  AgentCommand,
  Device,
  MetroProcessState,
  PairingFileState,
  Project,
} from '@bkb/protocol';
import { DEFAULT_SDK_ENDPOINT, PLACEHOLDER_APP_ID, agentRequestSchema } from '@bkb/protocol';
import { approveCurrent, rejectCurrent, settleApproval } from './config-approval';
import { readConfigText, writeConfigText } from './config-text';
import { effectiveFile, preflightIds, withFileSettings } from './file-settings';
import { PairingWatcher } from './pairing-watch';
import { RegistrationInbox } from './registration-inbox';
import type { RegistrationOutcome } from './registration-inbox';
import type { RegistrationRequest } from './registrations';
import { SessionStore } from './store';
import { PreflightService } from './preflight';
import { inspectProject, loadProjects, saveProjects } from './projects';
import { refreshDevices } from './devices';
import { PortForwarding, forwardedPorts } from './port-forwarding';
import { findTool } from './tool-paths';
import { MetroProcessService, foreignMetro, metroEndpointListening } from './metro-process';
import { CacheMemory } from './metro-cache';
import { appInstalled, installedVariant, launchApp, launchScheme } from './app-launch';
import { AppBuildService } from './app-build';
import {
  hashSteps,
  readPairingState,
  savePairingSettings,
  setPairingApp,
  writePairingFile,
} from './pairing-file';
import { startLocalListener } from './local-listener';
import { moveMetroPort, releaseMetroPort, scanMetro, stopMetro } from './metro-commands';
import type { MetroCommandContext } from './metro-commands';
import { LanPairing } from './lan-pairing';
import { MetroConnections } from './metro';
import {
  attachRegisteredMetro,
  forgetRegisteredMetro,
  pruneIdleMetros,
} from './metro-registration';
import { parentPort } from './parent-port';

const port = parentPort();

const store = new SessionStore();
let eventsNotified = false;
store.onEvents = () => {
  if (eventsNotified) return;
  eventsNotified = true;
  setTimeout(() => {
    eventsNotified = false;
    send({ type: 'events' });
  }, 80);
};
const metro = new MetroConnections(store);
const lan = new LanPairing(store);
const refresh = new RefreshService(store);
const native = new NativeService(store);
const output = new MetroOutputService(store);
const forwarding = new PortForwarding();
const metroProcesses = new MetroProcessService(
  store,
  async (project, port) => {
    const endpoint = `http://127.0.0.1:${port}`;
    if (!project.metroEndpoints.includes(endpoint))
      await attachRegisteredMetro(directory ?? '', store, metro, project.workspaceId, endpoint);
    await syncForwarding();
  },
  new CacheMemory(join(process.argv[2] ?? '', 'metro-cache.json')),
);
const preflight = new PreflightService(store);
// A change to a project's file on disk (a hand edit, a git pull) shows in Project › Config at once.
const pairingWatcher = new PairingWatcher((workspaceId) => {
  void refreshPairing(workspaceId)
    .then(() => store.onEvents?.())
    .catch(() => undefined);
});
const appBuilds = new AppBuildService(store, (project, deviceId) =>
  launchProject(project.workspaceId, deviceId, { freshMetro: false, afterBuild: true }),
);
const DEVICE_SYNC_MS = 5000;
const directory = process.argv[2];
if (!directory) throw new Error('Agent requires an explicit data directory.');
let closeServer: (() => Promise<void>) | undefined;
let inbox: RegistrationInbox | undefined;
let requests = Promise.resolve();

function send(message: unknown): void {
  if (port) port.postMessage(message);
  else if (process.send) process.send(message);
}

type AppCommand = Extract<AgentCommand, { type: 'reset-metro' | 'launch-app' | 'build-app' }>;

function isAppCommand(command: AgentCommand): command is AppCommand {
  return (
    command.type === 'reset-metro' || command.type === 'launch-app' || command.type === 'build-app'
  );
}

// Connect, Reset & restart Metro, and Build & install / Rebuild app.
function appCommand(command: AppCommand): Promise<void> {
  if (command.type === 'reset-metro') return resetMetro(command.projectId, command.deviceId);
  if (command.type === 'build-app')
    return buildProject(command.projectId, command.deviceId, command.rebuild);
  return launchProject(command.projectId, command.deviceId, { freshMetro: true });
}

function captureCommand(
  command: Extract<AgentCommand, { type: 'clear-events' | 'capture-pause' }>,
): void {
  if (!store.projects.has(command.workspaceId)) throw new Error('Workspace is unavailable.');
  if (command.type === 'clear-events') store.clearEvents(command);
  else store.setCapturePaused(command.workspaceId, command.layer, command.paused);
}

async function command(command: AgentCommand): Promise<void> {
  if (command.type === 'lan-pairing') return lan.action(command.action);
  if (command.type === 'refresh') return refresh.refresh(command.request);
  if (command.type === 'native-action') return native.action(command);
  if (command.type === 'clear-events' || command.type === 'capture-pause')
    return captureCommand(command);
  if (isFileCommand(command)) return fileCommand(command);
  if (command.type === 'pairing-file') return pairingFile(command.projectId, command.action);
  if (command.type === 'metro-process') return metroProcess(command.projectId, command.action);
  if (isMetroPageCommand(command)) return metroPageCommand(command);
  if (isAppCommand(command)) return appCommand(command);
  if (command.type === 'attach-metro-output')
    return output.attach(command.workspaceId, command.endpoint, command.file);
  if (command.type === 'detach-metro-output') {
    output.detach(command.workspaceId, command.endpoint);
    return;
  }
  switch (command.type) {
    case 'snapshot':
      lan.refreshInterfaces();
      return;
    case 'refresh-devices':
      await refreshDevices(store);
      await syncForwarding();
      return;
    case 'add-project':
      return addProjectCommand(command.root);
    case 'remove-project':
      await lan.closeWorkspace(command.projectId);
      native.closeWorkspace(command.projectId);
      output.closeWorkspace(command.projectId);
      metro.closeWorkspace(command.projectId);
      pairingWatcher.unwatch(command.projectId);
      store.removeProject(command.projectId);
      await saveProjects(directory ?? '', store);
      return;
    case 'add-metro':
      await attachRegisteredMetro(
        directory ?? '',
        store,
        metro,
        command.projectId,
        command.endpoint,
      );
      await syncForwarding();
      return;
    case 'remove-metro':
      output.detach(command.projectId, command.endpoint);
      store.assetExplorer.removeMetro(command.projectId, command.endpoint);
      await forgetRegisteredMetro(
        directory ?? '',
        store,
        metro,
        command.projectId,
        command.endpoint,
      );
      return;
      return;
    case 'renders':
      await store.renders.action(command.action);
      return;
    case 'asset-explorer':
    case 'inspector':
    case 'storage':
    case 'plugin':
    case 'sqlite-files':
    case 'network-body':
    case 'config-text':
      return;
    case 'network-body-limit':
      return store.networkBodies.setLimit(command.megabytes);
    case 'shutdown':
      await closeAgent();
      return;
  }
}

async function receive(message: unknown): Promise<void> {
  const request = agentRequestSchema.safeParse(message);
  if (!request.success) return;
  try {
    await command(request.data.command);
    if (request.data.command.type === 'network-body') {
      // A part of a full body; replies stay small, so no snapshot is attached.
      const networkBody = store.networkBodies.read(request.data.command.request);
      send({ id: request.data.id, ok: true, networkBody });
      return;
    }
    if (request.data.command.type === 'config-text') {
      const project = store.projects.get(request.data.command.projectId);
      send({
        id: request.data.id,
        ok: true,
        configText: project ? await readConfigText(project) : '',
      });
      return;
    }
    const assetExplorer =
      request.data.command.type === 'asset-explorer'
        ? store.assetExplorer.request(request.data.command.action)
        : undefined;
    const storage =
      request.data.command.type === 'storage'
        ? await store.storage.request(request.data.command.action)
        : undefined;
    const plugin =
      request.data.command.type === 'plugin'
        ? await store.pluginControl.request(request.data.command.action)
        : undefined;
    const sqliteFiles =
      request.data.command.type === 'sqlite-files'
        ? await store.sqliteFiles.action(request.data.command.action)
        : undefined;
    const inspector =
      request.data.command.type === 'inspector'
        ? await store.inspector.request(request.data.command.action)
        : undefined;
    send({
      id: request.data.id,
      ok: true,
      snapshot: store.snapshot({
        withoutEvents:
          request.data.command.type === 'snapshot' && request.data.command.withoutEvents === true,
      }),
      assetExplorer,
      storage,
      plugin,
      sqliteFiles,
      inspector,
    });
    if (request.data.command.type === 'shutdown') process.exit(0);
  } catch (error) {
    send({
      id: request.data.id,
      ok: false,
      error: error instanceof Error ? error.message : 'Agent operation failed.',
    });
  }
}

async function start(): Promise<void> {
  await loadProjects(directory ?? '', store);
  await pruneIdleMetros(directory ?? '', store, metroEndpointListening);
  closeServer = await startLocalListener(store, directory ?? '');
  await recordListenerEndpoint();
  const adb = findTool('adb', process.env.PATH);
  const xcrun = findTool('xcrun', process.env.PATH);
  store.tools = { ...(adb ? { adb } : {}), ...(xcrun ? { xcrun } : {}) };
  watchDevices();
  await loadPairingStates();
  for (const project of store.projects.values()) pairingWatcher.watch(project);
  inbox = new RegistrationInbox(directory ?? '', registerFromRequest, (message) => {
    store.notice(message);
    store.onEvents();
  });
  inbox.start();
  const enqueue = (message: unknown): void => {
    const request = agentRequestSchema.safeParse(message);
    if (
      request.success &&
      (request.data.command.type === 'storage' ||
        request.data.command.type === 'plugin' ||
        request.data.command.type === 'sqlite-files' ||
        request.data.command.type === 'network-body' ||
        request.data.command.type === 'native-action' ||
        request.data.command.type === 'refresh' ||
        request.data.command.type === 'launch-app' ||
        request.data.command.type === 'scan-metro' ||
        request.data.command.type === 'stop-metro' ||
        request.data.command.type === 'reset-metro' ||
        request.data.command.type === 'inspector')
    ) {
      void receive(message);
      return;
    }
    requests = requests
      .then(() => receive(message))
      .catch(() => store.notice('Agent request failed.'));
  };
  if (port) port.on('message', (message) => enqueue(message.data));
  else process.on('message', enqueue);
  send({ type: 'ready', protocolVersion: 1 });
}

// Adds a project folder. A folder BKB already holds (the same path after realpath) is not added
// twice: the project it holds is returned. A token an earlier file held keeps its app paired.
async function addProject(
  root: string,
  legacyToken?: string,
): Promise<{ project: Project; added: boolean }> {
  const canonical = await realpath(root);
  const held = [...store.projects.values()].find((project) => project.root === canonical);
  if (held) return { project: held, added: false };
  const project = await inspectProject(canonical, legacyToken);
  store.projects.set(project.workspaceId, project);
  await recordListenerEndpoint();
  await saveProjects(directory ?? '', store);
  pairingWatcher.watch(project);
  rememberPairing(
    project.workspaceId,
    await writePairingFile(project, takenPorts(project.workspaceId)),
  );
  // A project cloned from a repository that already has the file waits for the owner's decision.
  await refreshPairing(project.workspaceId);
  await syncForwarding();
  return { project, added: true };
}

async function addProjectCommand(root: string): Promise<void> {
  const { project, added } = await addProject(root);
  if (!added) store.notice(`${project.name} is already in BKB.`);
}

// A request the command-line tool left in BKB's data folder.
async function registerFromRequest(request: RegistrationRequest): Promise<RegistrationOutcome> {
  const { project, added } = await addProject(request.root, request.token);
  return {
    message: added ? `Added ${project.name} to BKB.` : `${project.name} is already in BKB.`,
  };
}

type FileCommand = Extract<
  AgentCommand,
  {
    type:
      | 'project-settings'
      | 'approve-preflight'
      | 'reject-preflight'
      | 'run-preflight'
      | 'write-config';
  }
>;

function isFileCommand(command: AgentCommand): command is FileCommand {
  return (
    command.type === 'project-settings' ||
    command.type === 'approve-preflight' ||
    command.type === 'reject-preflight' ||
    command.type === 'run-preflight' ||
    command.type === 'write-config'
  );
}

// What Setup does with the project's file: save its settings, approve its preflight commands,
// run them.
function fileCommand(command: FileCommand): Promise<void> {
  if (command.type === 'project-settings') return setProjectSettings(command);
  if (command.type === 'approve-preflight') return decidePreflight(command, approveCurrent);
  if (command.type === 'reject-preflight') return decidePreflight(command, rejectCurrent);
  if (command.type === 'write-config') return writeConfig(command);
  return runPreflight(command.projectId);
}

// Reads the project's file again and returns the project as one action sees it: the build
// settings and the approved preflight commands the file holds now.
async function projectForAction(projectId: string): Promise<Project> {
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  await refreshPairing(projectId);
  return withFileSettings(project, store.pairingFiles.get(projectId));
}

// Reads the project's file again, for Setup to show what it holds now.
async function refreshPairing(projectId: string): Promise<void> {
  const project = store.projects.get(projectId);
  if (project) rememberPairing(projectId, await readState(project));
}

// The file and the owner's decision on what it holds. A project approved as it is changes, so
// BKB's data is saved.
async function readState(project: Project): Promise<PairingFileState> {
  const { state, changed } = await settleApproval(project, await readPairingState(project));
  if (changed) await saveProjects(directory ?? '', store);
  return state;
}

async function runPreflight(projectId: string): Promise<void> {
  const project = await projectForAction(projectId);
  const file = store.pairingFiles.get(projectId);
  const port = store.metroProcesses.get(projectId)?.port ?? file?.metroPort;
  await preflight.run(project, port ?? 0, preflightIds(effectiveFile(project, file)));
}

// Saves what Config edits into the project's file. The owner typed the preflight commands
// there, so saving approves them.
async function setProjectSettings(
  command: Extract<AgentCommand, { type: 'project-settings' }>,
): Promise<void> {
  const project = store.projects.get(command.projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  await savePairingSettings(project, command.settings);
  await approveCurrent(project);
  preflight.invalidate(project.workspaceId);
  await saveProjects(directory ?? '', store);
  await refreshPairing(project.workspaceId);
}

// Writes the file as the owner typed it in the editor. They wrote the commands, so it approves
// them, like saving the form.
async function writeConfig(
  command: Extract<AgentCommand, { type: 'write-config' }>,
): Promise<void> {
  const project = store.projects.get(command.projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  await writeConfigText(project, command.text);
  await approveCurrent(project);
  preflight.invalidate(project.workspaceId);
  await saveProjects(directory ?? '', store);
  await refreshPairing(project.workspaceId);
}

// The owner decides on the commands they were shown, if the file still holds exactly those.
async function decidePreflight(
  command: Extract<AgentCommand, { type: 'approve-preflight' | 'reject-preflight' }>,
  decide: (project: Project) => Promise<void>,
): Promise<void> {
  const project = store.projects.get(command.projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  await refreshPairing(project.workspaceId);
  const held = store.pairingFiles.get(project.workspaceId)?.preflight ?? [];
  if (hashSteps(held) !== hashSteps(command.steps))
    throw new Error('bkb.config.json changed. Review it again.');
  await decide(project);
  preflight.invalidate(project.workspaceId);
  await saveProjects(directory ?? '', store);
  await refreshPairing(project.workspaceId);
}

// The application ID BKB opens on a device, from the file.
function savedApplicationId(workspaceId: string, device: Device): string | undefined {
  const file = store.pairingFiles.get(workspaceId);
  const id = device.platform === 'android' ? file?.android?.id : file?.ios?.id;
  return id === PLACEHOLDER_APP_ID ? undefined : id;
}

// Start uses the port from the project's pairing file, writing the file first if needed.
const metroContext: MetroCommandContext = {
  store,
  stopOwnMetro: (workspaceId) => metroProcesses.stop(workspaceId),
  rememberPairing: (workspaceId, state) => rememberPairing(workspaceId, state),
  takenPorts: (workspaceId) => takenPorts(workspaceId),
  forgetMetroPort: (workspaceId) => forgetMetroPort(workspaceId),
};

type MetroPageCommand = Extract<
  AgentCommand,
  { type: 'scan-metro' | 'stop-metro' | 'move-metro-port' | 'release-metro-port' }
>;

function isMetroPageCommand(command: AgentCommand): command is MetroPageCommand {
  return (
    command.type === 'scan-metro' ||
    command.type === 'stop-metro' ||
    command.type === 'move-metro-port' ||
    command.type === 'release-metro-port'
  );
}

// The Metro page: scan the ports, stop a Metro (or the program holding a port), move or
// release a project's Metro port.
function metroPageCommand(command: MetroPageCommand): Promise<void> {
  if (command.type === 'scan-metro') return scanMetro(metroContext);
  if (command.type === 'stop-metro')
    return stopMetro(metroContext, command.port, command.force, undefined, command.pid);
  const project = store.projects.get(command.projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  return command.type === 'move-metro-port'
    ? moveMetroPort(metroContext, project)
    : releaseMetroPort(metroContext, project);
}

async function metroProcess(
  projectId: string,
  action: 'start' | 'stop' | 'restart',
  reason?: string,
): Promise<void> {
  if (action === 'stop') {
    if (!store.projects.has(projectId)) throw new Error('Workspace is unavailable.');
    return metroProcesses.stop(projectId);
  }
  const project = await projectForAction(projectId);
  const saved = store.pairingFiles.get(projectId);
  let port = saved?.metroPort;
  // A file in an earlier shape is rewritten first: its app could not connect to this listener.
  if (!port || saved?.status === 'outdated') {
    const state = await writePairingFile(project, takenPorts(projectId));
    rememberPairing(projectId, state);
    port = state.metroPort;
  }
  if (!port) throw new Error('bkb.config.json belongs to another pairing; no Metro port is set.');
  const other = action === 'start' ? await foreignMetro(project, port) : undefined;
  if (other) {
    // Another project's Metro holds the saved port: pick a free one and save it.
    const state = await writePairingFile(project, takenPorts(projectId), new Set([port]));
    rememberPairing(projectId, state);
    port = state.metroPort;
    store.notice(`Port busy with a Metro for ${other}. This project's Metro uses ${port}.`);
    if (!port) throw new Error('No free Metro port was found.');
  }
  const current = store.metroProcesses.get(projectId)?.status;
  if (current !== 'running' && current !== 'starting' && current !== 'external')
    await preflight.ensure(
      project,
      port,
      preflightIds(effectiveFile(project, store.pairingFiles.get(projectId))),
    );
  if (action === 'restart') await metroProcesses.restart(project, port, reason);
  else await metroProcesses.start(project, port);
}

// Metro with a cleared cache, so Connect and Rebuild app always start fresh. A Metro BKB did
// not start cannot be restarted: it is attached as it is and Console says its cache stays.
async function freshMetro(projectId: string, reason: string): Promise<void> {
  const external = store.metroProcesses.get(projectId)?.status === 'external';
  await metroProcess(projectId, external ? 'start' : 'restart', reason);
  if (external)
    store.notice(
      'This Metro was not started by BKB, so its cache was not cleared. Restart it with --reset-cache (Expo: --clear) if needed.',
    );
}

// Connect: Metro first (a fresh one, or the one a build just started), then the installed
// development build on the device, pointed at that Metro.
async function launchProject(
  projectId: string,
  deviceId: string,
  options: { freshMetro: boolean; afterBuild?: boolean },
): Promise<void> {
  const afterBuild = options.afterBuild ?? false;
  const project = await projectForAction(projectId);
  if (options.freshMetro) await freshMetro(projectId, 'Metro cache cleared by Connect.');
  else await metroProcess(projectId, 'start');
  const state = await metroReady(projectId);
  const device = await connectedDevice(deviceId);
  const platform = device.platform;
  const savedAppId = savedApplicationId(projectId, device);
  if (!savedAppId)
    throw new Error(`Set ${platform}.id in bkb.config.json to the native application ID.`);
  const appId =
    platform === 'android' && project.build?.appId
      ? savedAppId
      : await installedAppId(project, device, savedAppId);
  if (!(await appInstalled(device, appId))) {
    if (afterBuild)
      throw new Error(
        `${appId} is not on the device after the build. Check ${platform}.id in bkb.config.json.`,
      );
    // First Connect on this device: build and install, which opens the app when it succeeds.
    await appBuilds.start(project, device, state.port);
    return;
  }
  const scheme = await launchScheme(project, device, appId);
  await launchApp(device, { appId, port: state.port, expoScheme: scheme });
  await syncForwarding();
}

// The saved application ID, or the one build variant of it installed on the device (a project
// whose ID changes per variant, such as `.staging`); the variant is saved to bkb.config.json so
// the app's runtime reports the ID of the process it runs in.
async function installedAppId(project: Project, device: Device, appId: string): Promise<string> {
  if (await appInstalled(device, appId)) return appId;
  const variant = await installedVariant(device, appId);
  if (!variant) return appId;
  rememberPairing(
    project.workspaceId,
    await setPairingApp(project, { [device.platform]: { id: variant } }),
  );
  store.notice(
    `Using ${variant}, installed on the device; bkb.config.json now names it as ${device.platform}.id.`,
  );
  return variant;
}

// Reset & restart: Metro restarts with a cleared cache (the project's own bundler: Expo CLI
// or the React Native CLI), then the app is relaunched on the device against it.
async function resetMetro(projectId: string, deviceId: string): Promise<void> {
  await metroProcess(projectId, 'restart');
  await launchProject(projectId, deviceId, { freshMetro: false });
}

// Build & install: Metro first so the port is known, then the project's own run command.
// Connect follows when the build succeeds. Rebuild app clears the Metro cache first and runs
// the native preparation (regenerate native folders, pod install) before the build.
async function buildProject(projectId: string, deviceId: string, rebuild: boolean): Promise<void> {
  const project = await projectForAction(projectId);
  if (rebuild) await freshMetro(projectId, 'Metro cache cleared by Rebuild app.');
  else await metroProcess(projectId, 'start');
  const port = store.metroProcesses.get(projectId)?.port;
  if (!port) throw new Error('Metro did not start. See Console for its output.');
  await preflight.ensure(
    project,
    port,
    preflightIds(effectiveFile(project, store.pairingFiles.get(projectId))),
  );
  await appBuilds.start(project, await connectedDevice(deviceId), port, rebuild);
}

async function connectedDevice(deviceId: string): Promise<Device> {
  if (!store.devices.some((device) => device.id === deviceId)) await refreshDevices(store);
  const device = store.devices.find((entry) => entry.id === deviceId);
  if (!device) throw new Error('The selected device is not connected.');
  return device;
}

async function metroReady(projectId: string): Promise<MetroProcessState> {
  for (let attempt = 0; attempt < 120; attempt++) {
    const state = store.metroProcesses.get(projectId);
    if (state?.status === 'running' || state?.status === 'external') return state;
    if (state?.status === 'error' || state?.status === 'stopped')
      throw new Error(state.message ?? 'Metro stopped before it was ready.');
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error('Metro did not become ready within 60 seconds. See Console for its output.');
}

// Connect project writes the pairing file; Setup can rewrite it or read it again from disk.
async function pairingFile(projectId: string, action: 'write' | 'read'): Promise<void> {
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  rememberPairing(
    projectId,
    action === 'write'
      ? await writePairingFile(project, takenPorts(projectId))
      : await readState(project),
  );
}

// Metro ports other projects already claim in their pairing files.
function takenPorts(workspaceId: string): Set<number> {
  return new Set(
    [...store.pairingFiles.values()]
      .filter((state) => state.workspaceId !== workspaceId)
      .flatMap((state) => (state.metroPort ? [state.metroPort] : [])),
  );
}

async function loadPairingStates(): Promise<void> {
  for (const project of store.projects.values())
    rememberPairing(project.workspaceId, await readState(project));
}

// Stores a project's pairing file state and tells the developer when the file was renamed.
function rememberPairing(workspaceId: string, state: PairingFileState): void {
  if (state.migrated) {
    const name = store.projects.get(workspaceId)?.name ?? 'the project';
    store.notice(`Renamed bkb.local.json to bkb.config.json in ${name}.`);
  }
  // A state from a rewrite carries no decision of its own: the previous one stands.
  const before = store.pairingFiles.get(workspaceId);
  const kept =
    state.approval || !before?.approval
      ? state
      : {
          ...state,
          approval: before.approval,
          ...(before.diff ? { diff: before.diff } : {}),
        };
  store.pairingFiles.set(workspaceId, kept);
  keepMetroPort(workspaceId, state);
  keepName(workspaceId, state);
}

// The project's name in BKB is the one in its file, not its folder's.
function keepName(workspaceId: string, state: PairingFileState): void {
  const project = store.projects.get(workspaceId);
  if (!project || !state.name || project.name === state.name) return;
  project.name = state.name;
  void saveProjects(directory ?? '', store).catch(() =>
    store.notice('The project name could not be saved.'),
  );
}

// The Metro port BKB chose is BKB's: it is kept with the project in BKB's data, not in the file.
// Changed in place, so what holds the project (a LAN session) still sees the same object.
function keepMetroPort(workspaceId: string, state: PairingFileState): void {
  const project = store.projects.get(workspaceId);
  if (!project || state.metroPortSource !== 'bkb' || !state.metroPort) return;
  if (project.metroPort === state.metroPort) return;
  project.metroPort = state.metroPort;
  void saveProjects(directory ?? '', store).catch(() =>
    store.notice('The Metro port could not be saved.'),
  );
}

// Forgets the port BKB chose for a project; the next Connect picks a free one again.
async function forgetMetroPort(workspaceId: string): Promise<void> {
  const project = store.projects.get(workspaceId);
  if (!project || project.metroPort === undefined) return;
  delete project.metroPort;
  await saveProjects(directory ?? '', store);
}

// Apps find the listener on the default address by themselves; a project's entry records the
// address only when the listener is somewhere else, for the Babel plugin to hand to the app.
async function recordListenerEndpoint(): Promise<void> {
  const endpoint = store.endpoint === DEFAULT_SDK_ENDPOINT ? undefined : store.endpoint;
  let changed = false;
  for (const project of store.projects.values()) {
    if (project.listenerEndpoint === endpoint) continue;
    if (endpoint === undefined) delete project.listenerEndpoint;
    else project.listenerEndpoint = endpoint;
    changed = true;
  }
  if (changed) await saveProjects(directory ?? '', store);
}

// Keeps `adb reverse` mappings current for Android devices that connect after startup.
async function syncForwarding(): Promise<void> {
  await forwarding.sync(store.devices, forwardedPorts(store.endpoint, store.projects.values()));
}

function watchDevices(): void {
  let running = false;
  const tick = (): void => {
    if (running) return;
    running = true;
    // Keeps the device list current (Android and Simulators) and the `adb reverse` mappings
    // in step with it, so devices appear without an explicit refresh.
    void refreshDevices(store)
      .then(syncForwarding)
      .catch(() => undefined)
      .finally(() => {
        running = false;
      });
  };
  tick();
  setInterval(tick, DEVICE_SYNC_MS).unref();
}

async function closeAgent(): Promise<void> {
  inbox?.close();
  pairingWatcher.close();
  preflight.close();
  metroProcesses.close();
  appBuilds.close();
  await forwarding.release();
  native.close();
  output.close();
  store.inspector.close();
  store.storage.close();
  store.pluginControl.close();
  store.sqliteFiles.close();
  store.assetExplorer.close();
  metro.close();
  await lan.close();
  await closeServer?.();
  await drainNativeStreams();
}

process.on('disconnect', () => {
  void closeAgent().finally(() => process.exit(0));
});
start().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Agent startup failed');
  process.exit(1);
});
