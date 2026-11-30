import { randomUUID } from 'node:crypto';
import { inspectorActionSchema, inspectorReplySchema, inspectorSupport } from '@bkb/protocol';
import type { InspectorAction, Target, Project, Device } from '@bkb/protocol';
import type { InspectorGeometry, InspectorSelection } from '../../protocol/src/inspector-provider';
interface Peer {
  target: Target;
  project: Project;
  instanceId: string;
  send(message: unknown): void;
}
interface Pending {
  peer: Peer;
  timer: ReturnType<typeof setTimeout>;
  resolve(data: InspectorGeometry | InspectorSelection): void;
  reject(error: Error): void;
}
export class InspectorRegistry {
  private readonly peers = new Map<string, Peer>();
  private readonly pending = new Map<string, Pending>();
  constructor(
    private readonly projects: Map<string, Project>,
    private readonly targets: Map<string, Target>,
    private readonly devices: () => Device[],
  ) {}
  register(
    target: Target,
    project: Project,
    instanceId: string,
    send: (message: unknown) => void,
  ): void {
    this.disconnect(target.id);
    const support = inspectorSupport(target.runtimeMetadata);
    if (!support.supported) {
      delete target.inspectorInstanceId;
      target.capabilities = {
        ...target.capabilities,
        inspector: { status: 'unavailable', reason: support.reason },
      };
      return;
    }
    this.peers.set(target.id, { target, project, instanceId, send });
    target.inspectorInstanceId = instanceId;
    target.capabilities = {
      ...target.capabilities,
      inspector: {
        status: 'limited',
        reason:
          'Opt-in native view inspector. Renderer and mounted root availability are checked on request.',
      },
    };
  }
  async request(input: InspectorAction): Promise<InspectorGeometry | InspectorSelection> {
    const action = inspectorActionSchema.parse(input);
    const peer = this.peers.get(action.scope.targetId);
    if (!peer || !this.current(peer, action))
      throw new Error('Inspector runtime, device binding or provider changed.');
    if (this.pending.size >= 2 || [...this.pending.values()].some((entry) => entry.peer === peer))
      throw new Error('Inspector operation already pending.');
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('Inspector request timed out.'));
      }, 5000);
      this.pending.set(id, {
        peer,
        timer,
        resolve: (data) => {
          if (this.current(peer, action)) resolve(data);
          else reject(new Error('Inspector ownership changed during the request.'));
        },
        reject,
      });
      try {
        peer.send({
          type: 'inspector-command',
          requestId: id,
          instanceId: peer.instanceId,
          command: action.command,
        });
      } catch {
        this.finish(id, new Error('Inspector disconnected.'));
      }
    });
  }
  receive(target: Target, message: unknown): void {
    const result = inspectorReplySchema.parse(message);
    const pending = this.pending.get(result.requestId);
    if (!pending || pending.peer.target !== target || result.instanceId !== pending.peer.instanceId)
      return;
    clearTimeout(pending.timer);
    this.pending.delete(result.requestId);
    if (result.error || !result.data)
      pending.reject(new Error(result.error ?? 'Inspector returned no data.'));
    else pending.resolve(result.data);
  }
  private current(peer: Peer, action: InspectorAction): boolean {
    const { target, project } = peer;
    return (
      this.peers.get(target.id) === peer &&
      this.targets.get(target.id) === target &&
      this.projects.get(project.workspaceId) === project &&
      target.status === 'connected' &&
      target.workspaceId === action.scope.workspaceId &&
      target.runtimeInstanceId === action.scope.runtimeInstanceId &&
      target.binding?.id === action.scope.bindingId &&
      target.binding.deviceId === action.scope.deviceId &&
      peer.instanceId === action.instanceId &&
      this.devices().some(
        (device) => device.id === action.scope.deviceId && device.status === 'connected',
      )
    );
  }
  private finish(id: string, error: Error): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.pending.delete(id);
    pending.reject(error);
  }
  disconnect(targetId: string): void {
    const peer = this.peers.get(targetId);
    if (!peer) return;
    this.peers.delete(targetId);
    for (const [id, pending] of this.pending)
      if (pending.peer === peer) this.finish(id, new Error('Inspector disconnected.'));
  }
  close(): void {
    for (const id of this.peers.keys()) this.disconnect(id);
  }
}
