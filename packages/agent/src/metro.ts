import { runtimeConsoleEvent } from './runtime-console';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { MAX_FRAME_BYTES, parseJsonFrame } from '@bkb/protocol';
import type { Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';
import { decodeFrame } from './frames';
import {
  assertMetroOwnership,
  normalizeMetroEndpoint,
  metroEndpointKey,
  resolveMetroDebuggerUrl,
  selectMetroDebuggerTargets,
} from './metro-endpoint';

const targetListSchema = z.array(
  z.object({
    id: z.string().min(1).max(128),
    title: z.string().max(256).optional(),
    description: z.string().max(256).optional(),
    webSocketDebuggerUrl: z.string().max(2048).optional(),
  }),
);
export class MetroConnections {
  private readonly sockets = new Map<string, { socket: WebSocket; target: Target }>();
  private readonly discoveries = new Map<
    string,
    { workspaceId: string; endpoint: string; controller: AbortController }
  >();

  constructor(private readonly store: SessionStore) {}

  async connect(project: Project, address: string): Promise<void> {
    const endpoint = normalizeMetroEndpoint(address);
    if (this.store.projects.get(project.workspaceId) !== project)
      throw new Error('Workspace not found.');
    assertMetroOwnership(this.store.projects.values(), project.workspaceId, endpoint);
    project.metroEndpoints = [
      ...project.metroEndpoints.filter(
        (saved) => metroEndpointKey(saved) !== metroEndpointKey(endpoint),
      ),
      endpoint,
    ];
    this.closeEndpoint(project.workspaceId, endpoint);
    const key = JSON.stringify([project.workspaceId, metroEndpointKey(endpoint)]);
    const controller = new AbortController();
    this.discoveries.set(key, { workspaceId: project.workspaceId, endpoint, controller });
    try {
      const response = await fetch(new URL('/json/list', endpoint), {
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Metro discovery returned HTTP ${response.status}.`);
      }
      const targets = targetListSchema.parse(parseJsonFrame(await readMetroDiscovery(response)));
      if (
        this.discoveries.get(key)?.controller !== controller ||
        this.store.projects.get(project.workspaceId) !== project
      )
        return;
      for (const runtime of selectMetroDebuggerTargets(targets)) {
        if (!runtime.webSocketDebuggerUrl) continue;
        const url = resolveMetroDebuggerUrl(runtime.webSocketDebuggerUrl, new URL(endpoint));
        if (url)
          this.attach(
            project,
            endpoint,
            runtime.id,
            runtime.title ?? runtime.description ?? 'React Native runtime',
            url.href,
          );
      }
      if (!targets.length)
        this.store.notice(
          'Metro is reachable but has no debuggable runtime. Open a development build and reconnect.',
        );
    } catch (error) {
      if (controller.signal.aborted) return;
      throw new Error(
        'Could not attach Metro. Check the endpoint and make sure the bundler is running.',
        { cause: error },
      );
    } finally {
      if (this.discoveries.get(key)?.controller === controller) this.discoveries.delete(key);
    }
  }

  closeEndpoint(workspaceId: string, endpoint: string): void {
    for (const [key, discovery] of this.discoveries) {
      if (
        discovery.workspaceId !== workspaceId ||
        metroEndpointKey(discovery.endpoint) !== metroEndpointKey(endpoint)
      )
        continue;
      this.discoveries.delete(key);
      discovery.controller.abort();
    }
    for (const [key, attachment] of this.sockets) {
      if (
        attachment.target.workspaceId !== workspaceId ||
        !attachment.target.metroEndpoint ||
        metroEndpointKey(attachment.target.metroEndpoint) !== metroEndpointKey(endpoint)
      )
        continue;
      attachment.target.status = 'disconnected';
      this.sockets.delete(key);
      attachment.socket.terminate();
    }
  }

  closeWorkspace(workspaceId: string): void {
    const endpoints = new Set([
      ...[...this.discoveries.values()]
        .filter((entry) => entry.workspaceId === workspaceId)
        .map((entry) => entry.endpoint),
      ...[...this.sockets.values()]
        .filter((entry) => entry.target.workspaceId === workspaceId)
        .map((entry) => entry.target.metroEndpoint),
    ]);
    for (const endpoint of endpoints) if (endpoint) this.closeEndpoint(workspaceId, endpoint);
  }

  close(): void {
    for (const discovery of this.discoveries.values()) discovery.controller.abort();
    this.discoveries.clear();
    for (const { socket, target } of this.sockets.values()) {
      target.status = 'disconnected';
      socket.terminate();
    }
    this.sockets.clear();
  }

  private attach(
    project: Project,
    endpoint: string,
    runtimeId: string,
    name: string,
    url: string,
  ): void {
    const id = JSON.stringify([project.workspaceId, endpoint, runtimeId]);
    this.sockets.get(id)?.socket.terminate();
    const target: Target = {
      id,
      projectId: project.id,
      workspaceId: project.workspaceId,
      runtimeInstanceId: randomUUID(),
      appId: '',
      name,
      source: 'metro',
      status: 'connected',
      metroEndpoint: endpoint,
    };
    const socket = new WebSocket(url, {
      origin: new URL(endpoint).origin,
      maxPayload: 262144,
      handshakeTimeout: 5000,
    });
    this.sockets.set(id, { socket, target });
    const isCurrent = (): boolean =>
      this.sockets.get(id)?.socket === socket &&
      this.store.projects.get(project.workspaceId) === project;
    socket.on('open', () => {
      if (!isCurrent()) {
        socket.terminate();
        return;
      }
      this.store.targets.set(id, target);
      socket.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }));
    });
    socket.on('message', (frame) => {
      if (isCurrent()) this.consoleEvent(target, decodeFrame(frame));
    });
    socket.on('close', () => {
      if (!isCurrent()) return;
      this.sockets.delete(id);
      target.status = 'disconnected';
    });
    socket.on('error', () => {
      if (!isCurrent()) return;
      target.status = 'disconnected';
      this.store.notice('Metro debugger connection failed. Check for another attached debugger.');
    });
  }

  private consoleEvent(target: Target, frame: string): void {
    try {
      const message = parseJsonFrame(frame);
      if (
        z.object({ method: z.literal('Runtime.executionContextsCleared') }).safeParse(message)
          .success
      ) {
        target.runtimeInstanceId = randomUUID();
        return;
      }
      const event = runtimeConsoleEvent(message);
      if (event) this.store.runtimeLog(target, event.name, event.payload, event.level);
    } catch {
      this.store.notice('A runtime message exceeded supported parsing limits.');
    }
  }
}

async function readMetroDiscovery(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Metro discovery returned no body.');
  const chunks: Uint8Array[] = [];
  let sizeBytes = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      const value: unknown = chunk.value;
      if (!(value instanceof Uint8Array)) throw new Error('Invalid Metro discovery body chunk.');
      sizeBytes += value.byteLength;
      if (sizeBytes > MAX_FRAME_BYTES)
        throw new Error('Metro discovery exceeds the response limit.');
      chunks.push(value);
    }
    return Buffer.concat(chunks).toString('utf8');
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
