import { randomUUID } from 'node:crypto';
import { WebSocket } from 'ws';
import { z } from 'zod';
import type { RefreshRequest, Project, Target } from '@bkb/protocol';
import type { SessionStore } from './store';
import { assertMetroOwnership, metroEndpointKey, normalizeMetroEndpoint } from './metro-endpoint';
const replySchema = z.strictObject({
  type: z.literal('runtime-reload-result'),
  requestId: z.string(),
  ok: z.boolean(),
});
export class RefreshService {
  private readonly busy = new Set<string>();
  private readonly recent = new Map<string, number>();
  constructor(private readonly store: SessionStore) {}
  async refresh(request: RefreshRequest): Promise<void> {
    const project = this.store.projects.get(request.workspaceId);
    if (!project) throw new Error('Workspace is unavailable.');
    const key =
      request.scope === 'runtime'
        ? JSON.stringify([request.scope, request.workspaceId, request.targetId])
        : JSON.stringify([request.scope, request.workspaceId, metroEndpointKey(request.endpoint)]);
    if (this.busy.has(key) || Date.now() - (this.recent.get(key) ?? 0) < 1500)
      throw new Error('Refresh is already pending or was just sent.');
    if (this.busy.size >= 4) throw new Error('Four Refresh operations are already pending.');
    this.busy.add(key);
    this.recent.set(key, Date.now());
    if (this.recent.size > 128) this.recent.delete(this.recent.keys().next().value ?? '');
    try {
      if (request.scope === 'runtime') await this.runtime(project, request);
      else await this.metro(project, request.endpoint);
    } finally {
      this.busy.delete(key);
    }
  }
  private async runtime(
    project: Project,
    request: Extract<RefreshRequest, { scope: 'runtime' }>,
  ): Promise<void> {
    const peer = this.store.reloadPeers.get(request.targetId);
    const target = this.store.targets.get(request.targetId);
    if (
      !peer ||
      !target ||
      peer.target !== target ||
      peer.project !== project ||
      target.workspaceId !== project.workspaceId ||
      target.status !== 'connected' ||
      target.runtimeInstanceId !== request.runtimeInstanceId
    )
      throw new Error(
        'Runtime changed or does not support SDK Refresh. Select a current runtime with a reload callback.',
      );
    const current = (): boolean =>
      this.store.projects.get(project.workspaceId) === project &&
      this.store.reloadPeers.get(target.id) === peer &&
      target.status === 'connected';
    await this.requestRuntime(target, peer.send, current);
    this.store.reloadPeers.delete(target.id);
    target.capabilities = {
      ...target.capabilities,
      refresh: {
        status: 'unavailable',
        reason: 'Refresh requested. Select the replacement runtime.',
      },
    };
    this.store.notice('Reload callback invoked: ' + target.name + '.');
  }
  private requestRuntime(
    target: Target,
    send: (message: unknown) => void,
    current: () => boolean,
  ): Promise<void> {
    const requestId = randomUUID();
    return new Promise((resolve, reject) => {
      const finish = (error?: Error): void => {
        clearTimeout(timer);
        this.store.reloadReplies.delete(target.id);
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              'No Refresh acknowledgement. The app may have reloaded; check its runtime before trying again.',
            ),
          ),
        4000,
      );
      this.store.reloadReplies.set(target.id, {
        target,
        receive: (message) => {
          const parsed = replySchema.safeParse(message);
          if (!parsed.success || parsed.data.requestId !== requestId) return;
          finish(
            !current()
              ? new Error('Runtime changed during Refresh.')
              : parsed.data.ok
                ? undefined
                : new Error('The application reload callback failed.'),
          );
        },
      });
      try {
        if (!current()) throw new Error('Runtime changed before Refresh.');
        send({ type: 'runtime-reload', requestId, runtimeInstanceId: target.runtimeInstanceId });
      } catch (error) {
        finish(error instanceof Error ? error : new Error('Could not send Refresh.'));
      }
    });
  }
  private async metro(project: Project, input: string): Promise<void> {
    const endpoint = normalizeMetroEndpoint(input);
    assertMetroOwnership(this.store.projects.values(), project.workspaceId, endpoint);
    const registration = project.metroEndpoints;
    const current = (): boolean =>
      this.store.projects.get(project.workspaceId) === project &&
      project.metroEndpoints === registration &&
      project.metroEndpoints.some(
        (saved) => metroEndpointKey(saved) === metroEndpointKey(endpoint),
      );
    if (!current()) throw new Error('Select one registered Metro endpoint.');
    await broadcastReload(endpoint, current);
    this.store.notice('Reload broadcast sent: ' + endpoint + '. Client completion is unconfirmed.');
  }
}
export function broadcastReload(endpoint: string, current: () => boolean): Promise<void> {
  const url = new URL('/message', endpoint);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, {
      origin: new URL(endpoint).origin,
      handshakeTimeout: 3000,
      maxPayload: 4096,
    });
    let settled = false;
    const finish = (error?: Error): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        socket.terminate();
        reject(error);
      } else {
        socket.close();
        const closing = setTimeout(() => socket.terminate(), 1000);
        closing.unref();
        socket.once('close', () => clearTimeout(closing));
        resolve();
      }
    };
    const timer = setTimeout(
      () => finish(new Error('Metro Refresh could not be sent before the connection deadline.')),
      4000,
    );
    socket.on('error', () => finish(new Error('Metro Refresh connection failed.')));
    socket.on('close', () => finish(new Error('Metro closed before Refresh was sent.')));
    socket.on('open', () => {
      if (!current()) {
        finish(new Error('Metro registration changed before Refresh.'));
        return;
      }
      socket.send(JSON.stringify({ version: 2, method: 'reload' }), (error) => {
        finish(
          error ??
            (current() ? undefined : new Error('Metro registration changed during Refresh.')),
        );
      });
    });
  });
}
