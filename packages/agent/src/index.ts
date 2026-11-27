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
import { agentRequestSchema } from '@bkb/protocol';
import { SessionStore } from './store';
import { inspectProject, loadProjects, saveProjects } from './projects';
import { refreshDevices } from './devices';
import { PortForwarding, forwardedPorts } from './port-forwarding';
import { findTool } from './tool-paths';
import { MetroProcessService, foreignMetro, metroEndpointListening } from './metro-process';
import { CacheMemory } from './metro-cache';
import { appInstalled, installedVariant, launchApp, launchScheme } from './app-launch';
import { AppBuildService } from './app-build';
import {
  ignorePairingFile,
  readPairingState,
  setPairingAppId,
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
const appBuilds = new AppBuildService(store, (project, deviceId) =>
  launchProject(project.workspaceId, deviceId, { freshMetro: false, afterBuild: true }),
);
const DEVICE_SYNC_MS = 5000;
const directory = process.argv[2];
if (!directory) throw new Error('Agent requires an explicit data directory.');
let closeServer: (() => Promise<void>) | undefined;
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

async function command(command: AgentCommand): Promise<void> {
  if (command.type === 'lan-pairing') return lan.action(command.action);
  if (command.type === 'refresh') return refresh.refresh(command.request);
  if (command.type === 'native-action') return native.action(command);
  if (command.type === 'clear-events' || command.type === 'capture-pause') {
    if (!store.projects.has(command.workspaceId)) throw new Error('Workspace is unavailable.');
    if (command.type === 'clear-events') store.clearEvents(command);
    else store.setCapturePaused(command.workspaceId, command.layer, command.paused);
    return;
  }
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
      return addProject(command.root);
    case 'remove-project':
      await lan.closeWorkspace(command.projectId);
      native.closeWorkspace(command.projectId);
      output.closeWorkspace(command.projectId);
      metro.closeWorkspace(command.projectId);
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
    case 'images':
      store.images.action(command);
      return;
    case 'renders':
      await store.renders.action(command.action);
      return;
    case 'asset-explorer':
    case 'inspector':
    case 'storage':
    case 'plugin':
    case 'network-body':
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
  const adb = findTool('adb', process.env.PATH);
  const xcrun = findTool('xcrun', process.env.PATH);
  store.tools = { ...(adb ? { adb } : {}), ...(xcrun ? { xcrun } : {}) };
  watchDevices();
  await loadPairingStates();
  const enqueue = (message: unknown): void => {
    const request = agentRequestSchema.safeParse(message);
    if (
      request.success &&
      (request.data.command.type === 'storage' ||
        request.data.command.type === 'plugin' ||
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

async function addProject(root: string): Promise<void> {
  if ([...store.projects.values()].some((project) => project.root === root)) return;
  const project = await inspectProject(root);
  store.projects.set(project.workspaceId, project);
  await saveProjects(directory ?? '', store);
  rememberPairing(
    project.workspaceId,
    await writePairingFile(project, store.endpoint, takenPorts(project.workspaceId)),
  );
  await syncForwarding();
}

// Start uses the port from the project's pairing file, writing the file first if needed.
const metroContext: MetroCommandContext = {
  store,
  stopOwnMetro: (workspaceId) => metroProcesses.stop(workspaceId),
  rememberPairing: (workspaceId, state) => rememberPairing(workspaceId, state),
  takenPorts: (workspaceId) => takenPorts(workspaceId),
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
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  if (action === 'stop') return metroProcesses.stop(projectId);
  const saved = store.pairingFiles.get(projectId);
  let port = saved?.metroPort;
  // A file in an earlier shape is rewritten first: its app could not connect to this listener.
  if (!port || saved?.status === 'outdated') {
    const state = await writePairingFile(project, store.endpoint, takenPorts(projectId));
    rememberPairing(projectId, state);
    port = state.metroPort;
  }
  if (!port) throw new Error('bkb.config.json belongs to another pairing; no Metro port is set.');
  const other = action === 'start' ? await foreignMetro(project, port) : undefined;
  if (other) {
    // Another project's Metro holds the saved port: pick a free one and save it.
    const state = await writePairingFile(
      project,
      store.endpoint,
      takenPorts(projectId),
      new Set([port]),
    );
    rememberPairing(projectId, state);
    port = state.metroPort;
    store.notice(`Port busy with a Metro for ${other}. This project's Metro uses ${port}.`);
    if (!port) throw new Error('No free Metro port was found.');
  }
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
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  if (options.freshMetro) await freshMetro(projectId, 'Metro cache cleared by Connect.');
  else await metroProcess(projectId, 'start');
  const state = await metroReady(projectId);
  const savedAppId = store.pairingFiles.get(projectId)?.appId;
  if (!savedAppId) throw new Error('Set app.id in bkb.config.json to the native application ID.');
  const device = await connectedDevice(deviceId);
  const appId = await installedAppId(project, device, savedAppId);
  if (!(await appInstalled(device, appId))) {
    if (afterBuild)
      throw new Error(
        `${appId} is not on the device after the build. Check app.id in bkb.config.json.`,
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
  rememberPairing(project.workspaceId, await setPairingAppId(project, variant, store.endpoint));
  store.notice(
    `Using ${variant}, installed on the device; bkb.config.json now names it as app.id.`,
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
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  if (rebuild) await freshMetro(projectId, 'Metro cache cleared by Rebuild app.');
  else await metroProcess(projectId, 'start');
  const port = store.metroProcesses.get(projectId)?.port;
  if (!port) throw new Error('Metro did not start. See Console for its output.');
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

// Connect project writes the pairing file; Setup can rewrite it or add it to .gitignore.
async function pairingFile(projectId: string, action: 'write' | 'ignore'): Promise<void> {
  const project = store.projects.get(projectId);
  if (!project) throw new Error('Workspace is unavailable.');
  if (action === 'ignore') await ignorePairingFile(project);
  rememberPairing(
    projectId,
    action === 'write'
      ? await writePairingFile(project, store.endpoint, takenPorts(projectId))
      : await readPairingState(project, store.endpoint),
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
    rememberPairing(project.workspaceId, await readPairingState(project, store.endpoint));
}

// Stores a project's pairing file state and tells the developer when the file was renamed.
function rememberPairing(workspaceId: string, state: PairingFileState): void {
  if (state.migrated) {
    const name = store.projects.get(workspaceId)?.name ?? 'the project';
    store.notice(`Renamed bkb.local.json to bkb.config.json in ${name}.`);
  }
  store.pairingFiles.set(workspaceId, state);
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
  metroProcesses.close();
  appBuilds.close();
  await forwarding.release();
  native.close();
  output.close();
  store.inspector.close();
  store.storage.close();
  store.pluginControl.close();
  store.assetExplorer.close();
  store.images.close();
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
