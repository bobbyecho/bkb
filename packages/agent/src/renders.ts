import { randomUUID } from 'node:crypto';
import { rendersResultSchema } from '@bkb/protocol';
import type { Target, Project, RendersAction, RenderSession } from '@bkb/protocol';
interface Peer {
  target: Target;
  project: Project;
  instanceId: string;
  send: (message: unknown) => void;
  session: RenderSession;
  pending?: { requestId: string; finish: (error?: Error) => void };
}
export class RenderRegistry {
  private readonly peers = new Map<string, Peer>();
  private readonly retained = new Map<string, { project: Project; session: RenderSession }>();
  private commands: Promise<void> = Promise.resolve();
  constructor(
    private readonly targets: Map<string, Target>,
    private readonly projects: Map<string, Project>,
  ) {}
  register(
    target: Target,
    project: Project,
    instanceId: string | undefined,
    send: (message: unknown) => void,
  ): void {
    this.disconnect(target.id);
    this.retained.delete(target.id);
    if (!instanceId) return;
    this.peers.set(target.id, {
      target,
      project,
      instanceId,
      send,
      session: {
        workspaceId: target.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        instanceId,
        baselineId: null,
        state: {
          status: 'idle',
          reason: 'Observer registered; tracking has not started.',
          backends: [],
        },
      },
    });
  }
  snapshot(): RenderSession[] {
    const history = [...this.retained.values()]
      .filter(
        (entry) =>
          this.projects.get(entry.session.workspaceId) === entry.project &&
          this.targets.get(entry.session.targetId)?.runtimeInstanceId ===
            entry.session.runtimeInstanceId,
      )
      .map((entry) => entry.session);
    return [...history, ...[...this.peers.values()].map((peer) => peer.session)];
  }
  disconnect(targetId: string): void {
    const peer = this.peers.get(targetId);
    this.peers.delete(targetId);
    if (peer) {
      this.retained.set(targetId, {
        project: peer.project,
        session: {
          ...peer.session,
          state: {
            status: 'idle',
            reason: 'Runtime disconnected. Retained history is read-only.',
            backends: peer.session.state.backends,
          },
        },
      });
      if (this.retained.size > 16) {
        const oldest = this.retained.keys().next().value;
        if (oldest) this.retained.delete(oldest);
      }
    }
    peer?.pending?.finish(new Error('Render observer disconnected or replaced'));
  }
  removeWorkspace(workspaceId: string): void {
    for (const [targetId, peer] of this.peers)
      if (peer.target.workspaceId === workspaceId) this.disconnect(targetId);
    for (const [targetId, entry] of this.retained)
      if (entry.session.workspaceId === workspaceId) this.retained.delete(targetId);
  }
  action(action: RendersAction): Promise<void> {
    const command = this.commands.then(() => this.perform(action));
    this.commands = command.catch(() => undefined);
    return command;
  }
  private async perform(action: RendersAction): Promise<void> {
    const peer = this.peers.get(action.targetId);
    if (
      !peer ||
      peer.target !== this.targets.get(action.targetId) ||
      peer.project !== this.projects.get(action.workspaceId) ||
      peer.target.status !== 'connected' ||
      peer.target.workspaceId !== action.workspaceId ||
      peer.target.runtimeInstanceId !== action.runtimeInstanceId
    )
      throw new Error('Select the current exact runtime with a registered render observer.');
    if (peer.pending) throw new Error('A render observer command is already pending.');
    if ((action.operation === 'start' || action.operation === 'reset') && !action.baselineId)
      throw new Error('A baseline ID is required.');
    if (action.operation === 'highlight' && !action.highlight)
      throw new Error('Highlight settings are required.');
    if (
      action.operation === 'stop' &&
      action.baselineId &&
      action.baselineId !== peer.session.baselineId
    )
      throw new Error('The render baseline has been replaced.');
    if (action.operation === 'start' || action.operation === 'reset')
      await this.stopOtherTargets(peer);
    if (this.peers.get(action.targetId) !== peer)
      throw new Error('Render observer disconnected or replaced');
    const requestId = randomUUID();
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error): void => {
        clearTimeout(timer);
        delete peer.pending;
        if (error) reject(error);
        else resolve();
      };
      const timer = setTimeout(
        () => finish(new Error('Render observer did not acknowledge the command.')),
        5000,
      );
      peer.pending = { requestId, finish };
      if (action.operation === 'start' || action.operation === 'reset')
        peer.session.baselineId = action.baselineId ?? null;
      try {
        peer.send({
          type: 'renders-command',
          requestId,
          instanceId: peer.instanceId,
          runtimeInstanceId: peer.target.runtimeInstanceId,
          operation: action.operation,
          ...(action.highlight ? { highlight: action.highlight } : {}),
          ...(action.baselineId ? { baselineId: action.baselineId } : {}),
        });
      } catch {
        finish(new Error('Render observer command could not be sent.'));
      }
    });
  }
  private async stopOtherTargets(selected: Peer): Promise<void> {
    for (const peer of this.peers.values()) {
      if (peer === selected || peer.session.state.status !== 'tracking') continue;
      await this.perform({
        workspaceId: peer.target.workspaceId,
        targetId: peer.target.id,
        runtimeInstanceId: peer.target.runtimeInstanceId,
        operation: 'stop',
      });
    }
  }
  receive(target: Target, message: unknown): void {
    const peer = this.peers.get(target.id),
      result = rendersResultSchema.safeParse(message);
    if (
      !peer ||
      peer.target !== target ||
      !result.success ||
      result.data.instanceId !== peer.instanceId ||
      result.data.runtimeInstanceId !== target.runtimeInstanceId ||
      result.data.requestId !== peer.pending?.requestId
    )
      return;
    peer.session.state = result.data.state;
    peer.pending.finish();
  }
}
