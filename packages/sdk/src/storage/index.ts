import { loggingEnabled } from '../environment';
import { LoggerTransport } from '../transport';
import type { TransportExtension } from '../transport';
import { createId } from '../types';
import { resolveCompanion } from '../configuration';
import type { ConnectionOptions, LoggerConfig, ConnectionState } from '../types';
import type {
  StorageIntegration,
  StorageProviderInfo,
  StorageIdentity,
  StorageWireRequest,
} from '../../../protocol/src/storage-provider';
import { storageCommand, storageIdentity, sameStorageIdentity } from './commands';
import { StorageListing } from './listing';
export { createAsyncStorageProvider } from './async-storage';
export type {
  StorageIntegration,
  ReadOnlyStorageProvider,
} from '../../../protocol/src/storage-provider';

export interface StorageDiagnostics {
  getConnectionState(): ConnectionState;
  disposeProvider(id: string, namespace: string): void;
  disconnect(): void;
}
export function createStorageDiagnostics(
  integrations: ReadonlyArray<StorageIntegration>,
  options: ConnectionOptions = {},
): StorageDiagnostics {
  const config = resolveCompanion(options, ' Storage');
  if (!loggingEnabled(config.enabled))
    return {
      getConnectionState: () => 'disabled',
      disposeProvider: () => undefined,
      disconnect: () => undefined,
    };
  return new StorageClient(config, integrations);
}
class StorageClient implements StorageDiagnostics, TransportExtension {
  readonly hello: { storageProviders: StorageProviderInfo[] };
  private readonly listings = new Map<string, StorageListing>();
  private readonly active = new Map<string, StorageWireRequest>();
  private readonly seen = new Set<string>();
  private scope: StorageIdentity | undefined;
  private readonly transport: LoggerTransport;
  constructor(config: LoggerConfig, integrations: ReadonlyArray<StorageIntegration>) {
    if (!integrations.length || integrations.length > 4)
      throw new Error('Register between one and four storage providers.');
    this.hello = {
      storageProviders: integrations.map(({ provider, version, enumeration }) => {
        const instanceId = createId();
        this.listings.set(instanceId, new StorageListing({ provider, version, enumeration }));
        return { id: provider.id, namespace: provider.namespace, version, enumeration, instanceId };
      }),
    };
    this.transport = new LoggerTransport(config, createId(), this);
  }
  getConnectionState(): ConnectionState {
    return this.transport.getState();
  }
  disconnect(): void {
    this.transport.disconnect();
    this.listings.forEach((listing) => listing.dispose());
    this.listings.clear();
  }
  disposeProvider(id: string, namespace: string): void {
    const provider = this.hello.storageProviders.find(
      (entry) => entry.id === id && entry.namespace === namespace,
    );
    if (!provider) return;
    this.active.delete(provider.instanceId);
    this.listings.get(provider.instanceId)?.dispose();
    this.listings.delete(provider.instanceId);
    this.hello.storageProviders = this.hello.storageProviders.filter((entry) => entry !== provider);
    this.transport.sendDiagnostic({ type: 'storage-disposed', instanceId: provider.instanceId });
    if (!this.hello.storageProviders.length) this.disconnect();
  }
  receive(input: unknown): void {
    if (typeof input !== 'object' || input === null || !('type' in input)) return;
    if (input.type === 'ready' && 'storageScope' in input) {
      this.scope = storageIdentity(input.storageScope);
      this.seen.clear();
      return;
    }
    if (input.type === 'storage-ping' && 'nonce' in input && typeof input.nonce === 'string') {
      this.transport.sendDiagnostic({ type: 'storage-pong', nonce: input.nonce });
      return;
    }
    if (input.type === 'storage-cancel' && 'requestId' in input) {
      for (const [id, command] of this.active)
        if (command.requestId === input.requestId) this.active.delete(id);
      return;
    }
    const command = storageCommand(input);
    if (!command || !this.scope || this.seen.has(command.requestId)) return;
    const scope = { ...this.scope, providerInstanceId: command.scope.providerInstanceId };
    const listing = this.listings.get(scope.providerInstanceId);
    if (
      !listing ||
      !sameStorageIdentity(scope, command.scope) ||
      this.active.has(scope.providerInstanceId)
    )
      return;
    this.seen.add(command.requestId);
    if (this.seen.size > 128) {
      const oldest = this.seen.values().next().value;
      if (oldest) this.seen.delete(oldest);
    }
    this.active.set(scope.providerInstanceId, command);
    void this.execute(listing, command);
  }
  private async execute(listing: StorageListing, command: StorageWireRequest): Promise<void> {
    const envelope = {
      type: 'storage-result',
      version: 1,
      scope: command.scope,
      requestId: command.requestId,
    };
    try {
      const data = await listing.execute(command);
      if (this.active.get(command.scope.providerInstanceId) === command)
        this.transport.sendDiagnostic({ ...envelope, data });
    } catch {
      if (this.active.get(command.scope.providerInstanceId) === command)
        this.transport.sendDiagnostic({
          ...envelope,
          error: 'Storage provider could not complete this read.',
        });
    } finally {
      if (this.active.get(command.scope.providerInstanceId) === command)
        this.active.delete(command.scope.providerInstanceId);
    }
  }
  disconnected(): void {
    this.active.clear();
    this.scope = undefined;
    this.listings.forEach((listing) => listing.dispose());
  }
}
