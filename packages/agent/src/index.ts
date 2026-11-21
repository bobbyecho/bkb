import { RefreshService } from './refresh';
import { drainNativeStreams } from './native/platform';
import { NativeService } from './native/service';
import { MetroOutputService } from './metro-output';
import type { AgentCommand } from '@bkb/protocol';
import { agentRequestSchema } from '@bkb/protocol';
import { SessionStore } from './store';
import { inspectProject, loadProjects, saveProjects } from './projects';
import { refreshDevices } from './devices';
import { startLocalListener } from './local-listener';
import { LanPairing } from './lan-pairing';
import { MetroConnections } from './metro';
import { attachRegisteredMetro, forgetRegisteredMetro } from './metro-registration';
import { parentPort } from './parent-port';

const port = parentPort();

const store = new SessionStore();
const metro = new MetroConnections(store);
const lan = new LanPairing(store);
const refresh = new RefreshService(store);
const native = new NativeService(store);
const output = new MetroOutputService(store);
const directory = process.argv[2];
if (!directory) throw new Error('Agent requires an explicit data directory.');
let closeServer: (() => Promise<void>) | undefined;
let requests = Promise.resolve();

function send(message: unknown): void {
  if (port) port.postMessage(message);
  else if (process.send) process.send(message);
}

async function command(command: AgentCommand): Promise<void> {
  if (command.type === 'lan-pairing') return lan.action(command.action);
  if (command.type === 'refresh') return refresh.refresh(command.request);
  if (command.type === 'native-action') return native.action(command);
  if (command.type === 'clear-events') {
    if (!store.projects.has(command.workspaceId)) throw new Error('Workspace is unavailable.');
    store.clearEvents(command);
    return;
  }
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
      return;
    case 'add-project': {
      if ([...store.projects.values()].some((project) => project.root === command.root)) return;
      const project = await inspectProject(command.root);
      store.projects.set(project.workspaceId, project);
      await saveProjects(directory ?? '', store);
      return;
    }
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
      return;
    case 'inspector':
      return;
    case 'storage':
      return;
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
    const assetExplorer =
      request.data.command.type === 'asset-explorer'
        ? store.assetExplorer.request(request.data.command.action)
        : undefined;
    const storage =
      request.data.command.type === 'storage'
        ? await store.storage.request(request.data.command.action)
        : undefined;
    const inspector =
      request.data.command.type === 'inspector'
        ? await store.inspector.request(request.data.command.action)
        : undefined;
    send({
      id: request.data.id,
      ok: true,
      snapshot: store.snapshot(),
      assetExplorer,
      storage,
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
  closeServer = await startLocalListener(store, directory ?? '');
  const enqueue = (message: unknown): void => {
    const request = agentRequestSchema.safeParse(message);
    if (
      request.success &&
      (request.data.command.type === 'storage' ||
        request.data.command.type === 'native-action' ||
        request.data.command.type === 'refresh' ||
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

async function closeAgent(): Promise<void> {
  native.close();
  output.close();
  store.inspector.close();
  store.storage.close();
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
