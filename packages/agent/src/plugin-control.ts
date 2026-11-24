import { randomUUID } from 'node:crypto';
import { pluginActionSchema, pluginResultSchema, pluginWireResultSchema } from '@bkb/protocol';
import type {
  PluginAction,
  PluginCapability,
  PluginCommandMessage,
  PluginResult,
  Project,
  Target,
} from '@bkb/protocol';

const REQUEST_DEADLINE_MS = 5000;
const MAX_PENDING_PER_RUNTIME = 8;

interface Pending {
  capability: PluginCapability;
  timer: ReturnType<typeof setTimeout>;
  resolve(result: PluginResult): void;
  reject(error: Error): void;
}

interface Peer {
  target: Target;
  project: Project;
  capabilities: Set<PluginCapability>;
  send(message: unknown): void;
  pending: Map<string, Pending>;
}

// Requests from the desktop to a plugin in one app runtime (refetch a query, read its data) and
// the replies. A request names the exact current runtime; it is sent to that runtime's socket
// only, answers after five seconds with an error, and is rejected when the runtime goes away.
export class PluginControl {
  private readonly peers = new Map<string, Peer>();

  constructor(
    private readonly targets: Map<string, Target>,
    private readonly projects: Map<string, Project>,
  ) {}

  register(
    target: Target,
    project: Project,
    capabilities: PluginCapability[],
    send: (message: unknown) => void,
  ): void {
    this.disconnect(target.id, 'Runtime connection replaced');
    if (!capabilities.length) return;
    this.peers.set(target.id, {
      target,
      project,
      capabilities: new Set(capabilities),
      send,
      pending: new Map(),
    });
  }

  disconnect(targetId: string, reason = 'The app disconnected.'): void {
    const peer = this.peers.get(targetId);
    if (!peer) return;
    this.peers.delete(targetId);
    for (const pending of peer.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error(reason));
    }
    peer.pending.clear();
  }

  close(): void {
    for (const id of [...this.peers.keys()]) this.disconnect(id, 'BKB is shutting down.');
  }

  async request(raw: unknown): Promise<PluginResult> {
    const action = pluginActionSchema.parse(raw);
    const peer = this.currentPeer(action);
    if (!peer.capabilities.has(action.capability))
      throw new Error('That plugin is not active in this app.');
    if (peer.pending.size >= MAX_PENDING_PER_RUNTIME)
      throw new Error('Too many plugin requests are pending for this app.');
    const requestId = randomUUID();
    return new Promise<PluginResult>((resolve, reject) => {
      const timer = setTimeout(() => {
        peer.pending.delete(requestId);
        reject(new Error('The app did not answer in time.'));
      }, REQUEST_DEADLINE_MS);
      peer.pending.set(requestId, { capability: action.capability, timer, resolve, reject });
      const message: PluginCommandMessage = {
        type: 'plugin-command',
        requestId,
        capability: action.capability,
        runtimeInstanceId: action.runtimeInstanceId,
        command: action.command,
      };
      try {
        peer.send(message);
      } catch (error) {
        clearTimeout(timer);
        peer.pending.delete(requestId);
        reject(error instanceof Error ? error : new Error('Could not reach the app.'));
      }
    });
  }

  // A reply from the app. It must come from the runtime it was asked of and answer a request
  // that is still pending; anything else is ignored.
  receive(target: Target, message: unknown): void {
    const parsed = pluginWireResultSchema.safeParse(message);
    const peer = this.peers.get(target.id);
    if (!parsed.success || !peer || peer.target !== target) return;
    const pending = peer.pending.get(parsed.data.requestId);
    if (
      !pending ||
      pending.capability !== parsed.data.capability ||
      parsed.data.runtimeInstanceId !== target.runtimeInstanceId
    )
      return;
    peer.pending.delete(parsed.data.requestId);
    clearTimeout(pending.timer);
    const result = pluginResultSchema.safeParse({
      capability: parsed.data.capability,
      result: parsed.data.result,
    });
    if (result.success) pending.resolve(result.data);
    else pending.reject(new Error('The app sent a reply BKB does not understand.'));
  }

  private currentPeer(action: PluginAction): Peer {
    const peer = this.peers.get(action.targetId);
    if (
      !peer ||
      peer.target !== this.targets.get(action.targetId) ||
      peer.project !== this.projects.get(action.workspaceId) ||
      peer.target.status !== 'connected' ||
      peer.target.workspaceId !== action.workspaceId ||
      peer.target.runtimeInstanceId !== action.runtimeInstanceId
    )
      throw new Error('The request must name the current exact runtime.');
    return peer;
  }
}
