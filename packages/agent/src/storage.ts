import { isSensitiveKey } from '@bkb/protocol';
import type { Project, Target } from '@bkb/protocol';
import {
  storageActionSchema,
  storageReplySchema,
  storagePreview,
} from '@bkb/protocol/storage-workbench';
import type { StorageAction, StorageSession, StorageResult } from '@bkb/protocol/storage-workbench';
import type {
  StorageData,
  StorageIdentity,
  StorageProviderInfo,
  StorageWireRequest,
} from '../../protocol/src/storage-provider';

interface Registration {
  session: StorageSession;
  target: Target;
  token: string;
  root: string;
  send(message: unknown): void;
  keys: Map<string, { label: string; redacted: boolean }>;
  listingId: string;
  nextCursor: string | undefined;
  seen: Set<string>;
}
interface Pending {
  owner: Registration;
  request: StorageWireRequest;
  timer: ReturnType<typeof setTimeout>;
  resolve(data: StorageData): void;
  reject(error: Error): void;
}
export class StorageRegistry {
  private readonly registrations = new Map<string, Registration>();
  private readonly pending = new Map<string, Pending>();
  constructor(
    private readonly projects: Map<string, Project>,
    private readonly targets: Map<string, Target>,
  ) {}
  register(
    target: Target,
    providers: StorageProviderInfo[],
    send: (message: unknown) => void,
  ): void {
    this.disconnect(target.id);
    for (const [id, owner] of this.registrations)
      if (owner.session.status === 'disconnected') this.registrations.delete(id);
    if (this.registrations.size + providers.length > 16)
      throw new Error('Storage provider capacity reached.');
    const project = this.projects.get(target.workspaceId);
    if (!project) throw new Error('Storage workspace is unavailable.');
    for (const provider of providers) {
      const scope = {
        workspaceId: target.workspaceId,
        targetId: target.id,
        runtimeInstanceId: target.runtimeInstanceId,
        providerInstanceId: provider.instanceId,
      };
      this.registrations.set(this.key(scope), {
        session: {
          scope,
          provider,
          status: 'connected',
          reason: 'Read-only; best-effort values, not an atomic snapshot.',
        },
        target,
        token: project.token,
        root: project.root,
        send,
        keys: new Map(),
        listingId: '',
        nextCursor: undefined,
        seen: new Set(),
      });
    }
  }
  snapshot(): StorageSession[] {
    return [...this.registrations.values()].map((owner) => ({ ...owner.session }));
  }
  async request(input: StorageAction): Promise<StorageResult> {
    const action = storageActionSchema.parse(input);
    const workspaceId =
      action.operation === 'state' ? action.workspaceId : action.scope.workspaceId;
    if (!this.projects.has(workspaceId)) throw new Error('Select a registered workspace.');
    const sessions = (): StorageSession[] =>
      this.snapshot().filter((session) => session.scope.workspaceId === workspaceId);
    if (action.operation === 'state') return { sessions: sessions() };
    const owner = this.owner(action.scope);
    if (action.operation === 'cancel') {
      this.cancel(action.requestId, owner);
      return { sessions: sessions() };
    }
    if (owner.seen.has(action.requestId))
      throw new Error('Storage request identifier was already used.');
    if (action.operation === 'keys' && !action.cursor)
      for (const [id, pending] of this.pending) if (pending.owner === owner) this.cancel(id, owner);
    if (
      [...this.pending.values()].some((pending) => pending.owner === owner) ||
      this.pending.size >= 8
    )
      throw new Error('Storage read is already pending.');
    if (
      action.operation === 'values' &&
      (action.listingId !== owner.listingId || action.keyIds.some((id) => !owner.keys.has(id)))
    )
      throw new Error('Storage key listing is stale. Refresh keys.');
    if (
      action.operation === 'keys' &&
      action.cursor &&
      (action.cursor !== owner.nextCursor || action.listingId !== owner.listingId)
    )
      throw new Error('Storage cursor is stale.');
    if (action.operation === 'keys' && !action.cursor) {
      owner.keys.clear();
      owner.listingId = '';
      owner.nextCursor = undefined;
    }
    owner.seen.add(action.requestId);
    if (owner.seen.size > 128) {
      const oldest = owner.seen.values().next().value;
      if (oldest) owner.seen.delete(oldest);
    }
    const request: StorageWireRequest = { ...action, type: 'storage-request', version: 1 };
    const data = await this.issue(owner, request);
    this.owner(action.scope);
    return { sessions: sessions(), data };
  }
  private issue(owner: Registration, request: StorageWireRequest): Promise<StorageData> {
    if (this.pending.has(request.requestId))
      throw new Error('Storage request identifier is pending.');
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => this.cancel(request.requestId, owner, 'Storage read timed out.'),
        5000,
      );
      this.pending.set(request.requestId, { owner, request, timer, resolve, reject });
      try {
        owner.send(request);
      } catch {
        this.cancel(request.requestId, owner, 'Storage transport is unavailable.');
      }
    });
  }
  receive(target: Target, input: unknown): void {
    const reply = storageReplySchema.parse(input);
    const pending = this.pending.get(reply.requestId);
    if (!pending) return;
    const owner = this.owner(reply.scope);
    if (pending.owner !== owner || target !== owner.target)
      throw new Error('Storage reply owner mismatch.');
    if (reply.error) {
      this.settle(reply.requestId);
      pending.reject(new Error(reply.error));
      return;
    }
    const data = reply.data;
    if (!data || (pending.request.operation === 'keys') !== (data.kind === 'keys'))
      throw new Error('Storage result mismatch.');
    this.acceptData(owner, pending.request, data);
    this.settle(reply.requestId);
    pending.resolve(data);
  }
  private acceptData(owner: Registration, request: StorageWireRequest, data: StorageData): void {
    if (data.kind === 'keys') {
      if (
        (request.cursor && data.listingId !== owner.listingId) ||
        owner.keys.size + data.keys.length > 1000
      )
        throw new Error('Storage listing capacity or generation mismatch.');
      if (
        new Set(data.keys.map((key) => key.id)).size !== data.keys.length ||
        data.keys.some((key) => owner.keys.has(key.id))
      )
        throw new Error('Duplicate storage key identity.');
      owner.listingId = data.listingId;
      owner.nextCursor = data.nextCursor;
      for (const key of data.keys) {
        if (isSensitiveKey(key.label)) {
          key.label = '[redacted key]';
          key.redacted = true;
        }
        owner.keys.set(key.id, { label: key.label, redacted: key.redacted });
      }
      return;
    }
    const ids = request.keyIds ?? [];
    if (
      data.listingId !== owner.listingId ||
      data.values.length !== ids.length ||
      new Set(data.values.map((value) => value.keyId)).size !== ids.length ||
      data.values.some((value) => !ids.includes(value.keyId))
    )
      throw new Error('Storage value result mismatch.');
    for (const value of data.values)
      if (value.status === 'found') {
        if (owner.keys.get(value.keyId)?.redacted || value.preview.redacted)
          value.preview = { text: '[redacted]', format: 'text', redacted: true, truncated: false };
        else {
          const safe = storagePreview(owner.keys.get(value.keyId)?.label ?? '', value.preview.text);
          value.preview = { ...safe, truncated: safe.truncated || value.preview.truncated };
        }
      }
  }
  dispose(target: Target, instanceId: string): void {
    for (const owner of this.registrations.values())
      if (owner.target === target && owner.session.provider.instanceId === instanceId)
        this.stop(owner, 'Provider disposed.');
  }
  disconnect(targetId: string): void {
    for (const owner of this.registrations.values())
      if (owner.target.id === targetId) this.stop(owner, 'Storage runtime disconnected.');
  }
  removeWorkspace(workspaceId: string): void {
    for (const [id, owner] of this.registrations)
      if (owner.session.scope.workspaceId === workspaceId) {
        this.stop(owner, 'Workspace removed.');
        this.registrations.delete(id);
      }
  }
  close(): void {
    for (const owner of this.registrations.values()) this.stop(owner, 'Storage closed.');
    this.registrations.clear();
  }
  private owner(scope: StorageIdentity): Registration {
    const owner = this.registrations.get(this.key(scope));
    const project = this.projects.get(scope.workspaceId);
    if (
      !owner ||
      !project ||
      owner.token !== project.token ||
      owner.root !== project.root ||
      this.targets.get(scope.targetId) !== owner.target ||
      scope.runtimeInstanceId !== owner.target.runtimeInstanceId ||
      owner.target.status !== 'connected' ||
      owner.session.status !== 'connected'
    )
      throw new Error('Storage provider is unavailable in this runtime.');
    return owner;
  }
  private stop(owner: Registration, reason: string): void {
    for (const [id, pending] of this.pending)
      if (pending.owner === owner) this.cancel(id, owner, reason);
    owner.keys.clear();
    owner.listingId = '';
    owner.nextCursor = undefined;
    owner.session.status = 'disconnected';
    owner.session.reason = reason;
  }
  private cancel(id: string, owner: Registration, reason = 'Storage read cancelled.'): void {
    const pending = this.pending.get(id);
    if (!pending || pending.owner !== owner) return;
    this.settle(id);
    pending.reject(new Error(reason));
    try {
      owner.send({ type: 'storage-cancel', requestId: id, scope: owner.session.scope });
    } catch {
      /* Transport may already be gone during disposal. */
    }
  }
  private settle(id: string): void {
    const pending = this.pending.get(id);
    if (pending) clearTimeout(pending.timer);
    this.pending.delete(id);
  }
  private key(scope: StorageIdentity): string {
    return JSON.stringify([
      scope.workspaceId,
      scope.targetId,
      scope.runtimeInstanceId,
      scope.providerInstanceId,
    ]);
  }
}
