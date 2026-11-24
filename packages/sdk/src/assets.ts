import { loggingEnabled } from './environment';
import { LoggerTransport } from './transport';
import type { TransportExtension } from './transport';
import { createId } from './types';
import { resolveCompanion } from './configuration';
import type { ConnectionOptions, ConnectionState, LoggerConfig } from './types';
import type { RegisteredAsset } from '../../protocol/src/asset-registration';
import { MAX_ASSET_REGISTRATIONS } from '../../protocol/src/asset-registration';

export type { RegisteredAsset } from '../../protocol/src/asset-registration';
export interface AssetRegistry {
  register(assets: ReadonlyArray<RegisteredAsset>): boolean;
  getConnectionState(): ConnectionState;
  disconnect(): void;
}
export function createAssetRegistry(options: ConnectionOptions = {}): AssetRegistry {
  const config = resolveCompanion(options, ' Assets');
  if (!loggingEnabled(config.enabled))
    return {
      register: () => false,
      getConnectionState: () => 'disabled',
      disconnect: () => undefined,
    };
  return new RuntimeAssetRegistry(config);
}
class RuntimeAssetRegistry implements AssetRegistry, TransportExtension {
  readonly hello = { assetRegistry: { version: 1, registryId: createId() } };
  private readonly transport: LoggerTransport;
  private sequence = 0;
  private pending = false;
  private deadline: ReturnType<typeof setTimeout> | undefined;
  constructor(config: LoggerConfig) {
    this.transport = new LoggerTransport(config, createId(), this);
  }
  register(assets: ReadonlyArray<RegisteredAsset>): boolean {
    if (this.pending || assets.length < 1 || assets.length > MAX_ASSET_REGISTRATIONS) return false;
    try {
      const entries = assets.map(copyRegistration);
      if (entries.some((entry) => entry === undefined)) return false;
      const sent = this.transport.sendDiagnostic({
        type: 'asset-register',
        version: 1,
        registryId: this.hello.assetRegistry.registryId,
        sequence: this.sequence,
        entries,
      });
      if (sent) {
        this.sequence++;
        this.pending = true;
        this.deadline = setTimeout(() => this.disconnect(), 5000);
      }
      return sent;
    } catch {
      return false;
    }
  }
  getConnectionState(): ConnectionState {
    return this.transport.getState();
  }
  disconnect(): void {
    this.transport.disconnect();
  }
  receive(input: unknown): void {
    if (typeof input !== 'object' || input === null || !('type' in input)) return;
    if (input.type === 'ready') {
      this.sequence = 0;
      this.pending = false;
    }
    if (input.type === 'assets-ack' && 'sequence' in input && input.sequence === this.sequence - 1)
      this.disconnected();
    if (
      input.type === 'assets-ping' &&
      'nonce' in input &&
      typeof input.nonce === 'string' &&
      input.nonce.length <= 256
    )
      this.transport.sendDiagnostic({ type: 'assets-pong', nonce: input.nonce });
  }
  disconnected(): void {
    if (this.deadline !== undefined) clearTimeout(this.deadline);
    this.pending = false;
  }
}
function copyRegistration(asset: RegisteredAsset): RegisteredAsset | undefined {
  if (
    typeof asset.id !== 'string' ||
    !asset.id ||
    asset.id.length > 256 ||
    typeof asset.name !== 'string' ||
    !asset.name ||
    asset.name.length > 256 ||
    typeof asset.type !== 'string' ||
    !/^[a-zA-Z0-9]{1,16}$/.test(asset.type) ||
    !Array.isArray(asset.scales) ||
    !asset.scales.length ||
    asset.scales.length > 16 ||
    asset.scales.some((scale) => !Number.isFinite(scale) || scale <= 0 || scale > 64)
  )
    return;
  if (
    [asset.width, asset.height].some(
      (value) => value !== undefined && (!Number.isFinite(value) || value < 0 || value > 1000000),
    )
  )
    return;
  return {
    id: asset.id,
    name: asset.name,
    type: asset.type,
    scales: asset.scales.slice(),
    ...(asset.width === undefined ? {} : { width: asset.width }),
    ...(asset.height === undefined ? {} : { height: asset.height }),
  };
}
