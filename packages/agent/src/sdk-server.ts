import { sdkCapabilities } from './target-capabilities';
import { sdkHeartbeat } from './sdk-heartbeat';
import { randomUUID } from 'node:crypto';
import { authorizeLocal } from './sdk-authorization';
import type { AuthorizeSdk, SdkAuthorization } from './sdk-authorization';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import {
  MAX_FRAME_BYTES,
  PLUGIN_CAPABILITIES,
  parseJsonFrame,
  sdkHelloSchema,
  sdkBatchSchema,
  networkBodyChunkSchema,
} from '@bkb/protocol';
import type { Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';
import { decodeFrame } from './frames';

interface SdkSession {
  project: Project;
  target: Target;
  authorization: SdkAuthorization;
  hasSessionProtocol: boolean;
  hasImages: boolean;
  hasAssets: boolean;
  hasStorage: boolean;
}

function allowedOrigin({ origin, req }: { origin: string; req: IncomingMessage }): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).origin === `http://${req.headers.host ?? ''}`;
  } catch {
    return false;
  }
}

function createSdkTarget(project: Project, hello: ReturnType<typeof sdkHelloSchema.parse>): Target {
  const capabilities = sdkCapabilities(
    !!hello.nativeBinding,
    !!hello.imageProviders?.length,
    !!hello.storageProviders?.length,
    !!hello.renders,
    { stateStores: !!hello.plugins?.stateStores, queryCache: !!hello.plugins?.queryCache },
  );
  capabilities.assetRegistration = {
    status: hello.assetRegistry ? 'limited' : 'unavailable',
    reason: hello.assetRegistry
      ? 'Optional runtime asset registry; Assets inventory still uses the selected Metro graph.'
      : 'No runtime asset registry registered.',
  };
  capabilities.refresh = {
    status: hello.runtimeReload ? 'available' : 'unavailable',
    reason: hello.runtimeReload
      ? 'SDK reload callback registered.'
      : 'Register reload: () => DevSettings.reload() in the development logger configuration.',
  };
  return {
    id: `${project.workspaceId}:${hello.runtimeInstanceId}`,
    connectionGeneration: randomUUID(),
    projectId: project.id,
    workspaceId: project.workspaceId,
    runtimeInstanceId: hello.runtimeInstanceId,
    appId: hello.app.id,
    name: hello.app.name,
    source: 'sdk',
    status: 'connected',
    capabilityVersion: hello.capabilityVersion,
    runtimeMetadata: hello.runtimeMetadata,
    ...(hello.bundleOrigin ? { bundleOrigin: hello.bundleOrigin } : {}),
    capabilities,
    inspectorInstanceId: hello.inspector,
  };
}

function pairSdk(
  socket: WebSocket,
  message: unknown,
  store: SessionStore,
  owners: Map<string, WebSocket>,
  authorize: AuthorizeSdk,
): SdkSession {
  const hello = sdkHelloSchema.parse(message);
  if (hello.runtimeMetadata?.workflow === 'expo-go') throw new Error('Expo Go is unsupported.');
  const authorization = authorize(hello);
  if (!authorization?.valid()) throw new Error('Pairing failed');
  const { project } = authorization;
  if (
    [
      !!hello.assetRegistry,
      !!hello.imageProviders?.length,
      !!hello.storageProviders?.length,
    ].filter(Boolean).length > 1
  )
    throw new Error('Use independent optional diagnostic integrations.');
  const target = createSdkTarget(project, hello);
  const send = (message: unknown): void => {
    if (owners.get(target.id) !== socket || !authorization.valid())
      throw new Error('SDK session authorization expired or was replaced.');
    socket.send(JSON.stringify(message));
  };
  if (hello.imageProviders?.length) store.images.register(target, hello.imageProviders, send);
  else store.images.disconnect(target.id, 'Runtime connection replaced');
  if (hello.assetRegistry) store.assetExplorer.register(target, hello.assetRegistry.registryId);
  else store.assetExplorer.disconnect(target.id);
  if (hello.storageProviders) store.storage.register(target, hello.storageProviders, send);
  else store.storage.disconnect(target.id);
  const previous = owners.get(target.id);
  owners.set(target.id, socket);
  store.targets.set(target.id, target);
  if (hello.nativeBinding)
    store.nativePeers.set(target.id, {
      target,
      project,
      send,
    });
  else store.nativePeers.delete(target.id);
  if (hello.inspector) store.inspector.register(target, project, hello.inspector, send);
  else store.inspector.disconnect(target.id);
  registerReloadPeer(store, target, project, send, !!hello.runtimeReload);
  store.renders.register(target, project, hello.renders, send);
  store.pluginControl.register(
    target,
    project,
    PLUGIN_CAPABILITIES.filter((name) => !!hello.plugins?.[name]),
    send,
  );
  previous?.close(1008, 'Runtime connection replaced');
  replaceOlderRuntimes(store, owners, target);
  sendReady(socket, target, hello);

  return {
    authorization,
    hasSessionProtocol: hello.sessionProtocol === 1,
    project,
    target,
    hasImages: !!hello.imageProviders?.length,
    hasAssets: !!hello.assetRegistry,
    hasStorage: !!hello.storageProviders?.length,
  };
}

function releaseRuntime(store: SessionStore, targetId: string): void {
  store.nativePeers.delete(targetId);
  store.reloadPeers.delete(targetId);
  store.images.disconnect(targetId);
  store.assetExplorer.disconnect(targetId);
  store.storage.disconnect(targetId);
  store.inspector.disconnect(targetId);
  store.renders.disconnect(targetId);
  store.pluginControl.disconnect(targetId);
  store.forgetClientDrops(targetId);
  store.networkBodies.dropUnfinished(targetId);
}

// Images, Storage and the asset registry connect beside the app, each as its own runtime.
function runtimeRole(target: Target): string {
  const provided = (['storage', 'images', 'assetRegistration'] as const).filter((name) => {
    const status = target.capabilities?.[name]?.status;
    return status !== undefined && status !== 'unavailable';
  });
  return provided.length ? provided.join('+') : 'app';
}

// A project runs one app: when a runtime registers, every older SDK runtime of the same
// project and role is closed and forgotten, so the newest connection is the only one. A new
// app runtime replacing an older one is a reload: the workspace's captured data is cleared.
export function replaceOlderRuntimes(
  store: SessionStore,
  owners: Map<string, WebSocket>,
  target: Target,
): void {
  let replaced = false;
  for (const other of [...store.targets.values()]) {
    if (other.id === target.id || other.workspaceId !== target.workspaceId) continue;
    if (other.source !== 'sdk' || runtimeRole(other) !== runtimeRole(target)) continue;
    const socket = owners.get(other.id);
    owners.delete(other.id);
    releaseRuntime(store, other.id);
    store.networkBodies.removeTarget(other.id);
    store.targets.delete(other.id);
    socket?.close(1008, 'Runtime replaced by a newer connection');
    replaced = true;
  }
  if (replaced && runtimeRole(target) === 'app') store.clearForReload(target.workspaceId);
}

function acceptSdk(
  socket: WebSocket,
  store: SessionStore,
  owners: Map<string, WebSocket>,
  authorize: AuthorizeSdk,
): void {
  let session: SdkSession | undefined;
  let heartbeat: ReturnType<typeof sdkHeartbeat> | undefined;
  const deadline = setTimeout(() => socket.close(1008, 'Handshake required'), 5000);
  socket.on('message', (frame, binary) => {
    try {
      if (binary) throw new Error('Text frames required');
      const message = parseJsonFrame(decodeFrame(frame));
      if (!session) {
        session = pairSdk(socket, message, store, owners, authorize);
        heartbeat = heartbeatFor(socket, session);
        clearTimeout(deadline);
        return;
      }
      const { target, project } = session;
      if (
        owners.get(target.id) !== socket ||
        store.projects.get(target.workspaceId) !== project ||
        !session.authorization.valid()
      )
        throw new Error('Runtime connection no longer owns its workspace');
      if (
        message &&
        typeof message === 'object' &&
        'type' in message &&
        message.type === 'runtime-reload-result'
      ) {
        const reply = store.reloadReplies.get(target.id);
        if (reply?.target === target) reply.receive(message);
        return;
      }
      if (receiveDiagnostic(socket, store, session, heartbeat, message)) return;
      const parsed = sdkBatchSchema.parse(message);
      const batch = parsed.events;
      if (parsed.dropped) store.recordClientDrops(target, parsed.dropped);
      for (const event of batch) {
        store.addEvent({
          ...event,
          projectId: target.projectId,
          workspaceId: target.workspaceId,
          runtimeInstanceId: target.runtimeInstanceId,
          targetId: target.id,
          source: 'sdk',
        });
      }
      socket.send(JSON.stringify({ type: 'ack', sequence: batch.at(-1)?.sequence }));
    } catch {
      socket.close(1008, 'Invalid message or pairing credentials');
    }
  });
  socket.on('close', () => {
    heartbeat?.close();
    clearTimeout(deadline);
    if (!session || owners.get(session.target.id) !== socket) return;
    owners.delete(session.target.id);
    session.target.status = 'disconnected';
    delete session.target.binding;
    delete session.target.deviceId;
    releaseRuntime(store, session.target.id);
  });
  socket.on('error', () => socket.close());
}

function receiveDiagnostic(
  socket: WebSocket,
  store: SessionStore,
  session: SdkSession,
  heartbeat: ReturnType<typeof sdkHeartbeat> | undefined,
  message: unknown,
): boolean {
  if (typeof message !== 'object' || message === null) return false;
  const { target } = session;
  if ('tool' in message && message.tool === 'images' && session.hasImages) {
    store.images.receive(target.id, message);
    return true;
  }
  if (!('type' in message)) return false;
  if (message.type === 'network-body') {
    store.networkBodies.receive(target, networkBodyChunkSchema.parse(message));
    return true;
  }
  if (message.type === 'renders-result') {
    store.renders.receive(target, message);
    return true;
  }
  if (message.type === 'plugin-result') {
    store.pluginControl.receive(target, message);
    return true;
  }
  if (message.type === 'inspector-result' && target.inspectorInstanceId) {
    store.inspector.receive(target, message);
    return true;
  }
  if (session.hasAssets && message.type === 'asset-register') {
    const sequence = store.assetExplorer.receive(target, message);
    socket.send(JSON.stringify({ type: 'assets-ack', sequence }));
    return true;
  }
  if (session.hasStorage && message.type === 'storage-result') {
    store.storage.receive(target, message);
    return true;
  }
  if (
    session.hasStorage &&
    message.type === 'storage-disposed' &&
    'instanceId' in message &&
    typeof message.instanceId === 'string'
  ) {
    store.storage.dispose(target, message.instanceId);
    return true;
  }
  if (
    (session.hasSessionProtocol && message.type === 'session-pong') ||
    (session.hasImages && message.type === 'images-pong') ||
    (session.hasAssets && message.type === 'assets-pong') ||
    (session.hasStorage && message.type === 'storage-pong')
  ) {
    if (!heartbeat?.pong(message)) throw new Error('Invalid diagnostic heartbeat');
    return true;
  }
  return false;
}

export interface SdkServerHandle {
  endpoint: string;
  close(reason?: string): Promise<void>;
}
export async function openSdkServer(
  store: SessionStore,
  host: string,
  authorize: AuthorizeSdk,
  port = 0,
): Promise<SdkServerHandle> {
  const server = new WebSocketServer({
    host,
    port,
    maxPayload: MAX_FRAME_BYTES,
    verifyClient: (info: { origin: string; req: IncomingMessage }) =>
      server.clients.size < 32 && allowedOrigin(info),
  });
  server.on('connection', (socket) => acceptSdk(socket, store, store.sdkOwners, authorize));
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('SDK listener has no TCP address.');
  return {
    endpoint: `ws://${host}:${address.port}`,
    close: (reason) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          for (const client of server.clients) client.terminate();
        }, 1000);
        for (const client of server.clients) {
          if (reason) client.close(1008, reason);
          else client.terminate();
        }
        server.close(() => {
          clearTimeout(timer);
          resolve();
        });
      }),
  };
}
export async function startSdkServer(store: SessionStore, port = 0): Promise<() => Promise<void>> {
  const server = await openSdkServer(
    store,
    '127.0.0.1',
    (hello) => authorizeLocal(store.projects, hello),
    port,
  );
  store.endpoint = server.endpoint;
  return () => server.close();
}

function registerReloadPeer(
  store: SessionStore,
  target: Target,
  project: Project,
  send: (message: unknown) => void,
  enabled: boolean,
): void {
  if (enabled)
    store.reloadPeers.set(target.id, {
      target,
      project,
      send,
    });
  else store.reloadPeers.delete(target.id);
}

function sendReady(
  socket: WebSocket,
  target: Target,
  hello: ReturnType<typeof sdkHelloSchema.parse>,
): void {
  socket.send(
    JSON.stringify({
      type: 'ready',
      protocolVersion: 1,
      connectionGeneration: target.connectionGeneration,
      ...(hello.storageProviders?.length
        ? {
            storageScope: {
              workspaceId: target.workspaceId,
              targetId: target.id,
              runtimeInstanceId: target.runtimeInstanceId,
              providerInstanceId: hello.storageProviders[0]?.instanceId,
            },
          }
        : {}),
      ...(hello.imageProviders?.length
        ? {
            imageScope: {
              kind: 'runtime',
              projectId: target.projectId,
              workspaceId: target.workspaceId,
              targetId: target.id,
              runtimeInstanceId: target.runtimeInstanceId,
            },
          }
        : {}),
    }),
  );
}

function heartbeatFor(
  socket: WebSocket,
  session: SdkSession,
): ReturnType<typeof sdkHeartbeat> | undefined {
  if (session.hasSessionProtocol || session.hasImages || session.hasAssets || session.hasStorage)
    return sdkHeartbeat(
      socket,
      session.hasSessionProtocol
        ? 'session'
        : session.hasImages
          ? 'images'
          : session.hasAssets
            ? 'assets'
            : 'storage',
    );
  return undefined;
}
