import { loggingEnabled } from '../environment';
import { LoggerTransport } from '../transport';
import type { TransportExtension } from '../transport';
import { createId } from '../types';
import { resolveCompanion } from '../configuration';
import type { ConnectionOptions, LoggerConfig } from '../types';
import type {
  ImageCaptureCommand,
  ImageObservation,
  ImageProvider,
  ImageScope,
} from '../../../protocol/src/image-provider';
import type { ImageEventSink } from './observer';
import { parseImageCommand, readyImageScope, matchesImageCancellation } from './commands';

export interface ImageDiagnostics extends ImageEventSink {
  readonly enabled: boolean;
  disconnect(): void;
  getDroppedEventCount(): number;
}
type ProviderConfiguration = Array<{
  providerId: ImageProvider['providerId'];
  version: string;
  platform?: 'android' | 'ios';
  instrumentation?: 'explicit-wrappers' | 'babel-jsx';
}>;
declare const global: { __BKB_IMAGES_V1__?: Map<string, ImageDiagnostics> };
const localConnections = new Map<string, ImageDiagnostics>();
function connectionRegistry(): Map<string, ImageDiagnostics> {
  if (typeof global === 'undefined') return localConnections;
  if (!global.__BKB_IMAGES_V1__) global.__BKB_IMAGES_V1__ = new Map();
  return global.__BKB_IMAGES_V1__;
}
export function createImageDiagnostics(
  providers: ProviderConfiguration,
  options: ConnectionOptions = {},
): ImageDiagnostics {
  const config = resolveCompanion(options, ' Images');
  if (!loggingEnabled(config.enabled)) return new ImageDiagnosticsConnection(config, providers);
  const key = JSON.stringify([config.projectId, config.connection, config.app, providers]);
  const registry = connectionRegistry();
  const existing = registry.get(key);
  if (existing) return existing;
  while (registry.size >= 8) {
    const oldest = registry.values().next().value;
    if (!oldest) break;
    oldest.disconnect();
  }
  const connection = new ImageDiagnosticsConnection(config, providers, () => {
    registry.delete(key);
  });
  registry.set(key, connection);
  return connection;
}

class ImageDiagnosticsConnection implements ImageDiagnostics, TransportExtension {
  readonly enabled: boolean;
  readonly hello: Record<string, unknown>;
  private readonly providers: ImageProvider[];
  private readonly captures = new Map<string, { command: ImageCaptureCommand; sequence: number }>();
  private readonly listeners = new Set<(providerId?: string) => void>();
  private readonly transport: LoggerTransport | undefined;
  private scope: ImageScope | undefined;
  private readonly seenRequests = new Set<string>();
  private dropped = 0;
  private stopped = false;
  constructor(
    config: LoggerConfig,
    providers: ProviderConfiguration,
    private readonly release?: () => void,
  ) {
    this.enabled = loggingEnabled(config.enabled);
    this.providers = this.enabled
      ? providers.slice(0, 2).map((provider) => ({
          providerId: provider.providerId,
          providerInstanceId: createId(),
          providerVersion: provider.version,
          ...(provider.instrumentation ? { instrumentation: provider.instrumentation } : {}),
          coverage:
            provider.providerId === 'expo-image'
              ? ['lifecycle', 'dimensions', 'progress', 'cache']
              : provider.platform === 'ios'
                ? ['lifecycle', 'dimensions', 'progress']
                : ['lifecycle', 'dimensions'],
        }))
      : [];
    this.hello = { imageProviders: this.providers };
    if (this.enabled) this.transport = new LoggerTransport(config, createId(), this);
  }
  active(providerId: ImageProvider['providerId']): boolean {
    return !this.stopped && this.captures.has(providerId);
  }
  reportsByteProgress(providerId: ImageProvider['providerId']): boolean {
    const provider = this.providers.find((provider) => provider.providerId === providerId);
    return !!provider && provider.coverage.indexOf('progress') !== -1;
  }
  subscribe(listener: (providerId?: string) => void): () => void {
    if (this.enabled) this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  receive(message: unknown): void {
    if (
      message &&
      typeof message === 'object' &&
      'type' in message &&
      message.type === 'images-ping' &&
      'nonce' in message &&
      typeof message.nonce === 'string' &&
      message.nonce.length <= 256
    ) {
      this.transport?.sendDiagnostic({ type: 'images-pong', nonce: message.nonce });
      return;
    }
    const scope = readyImageScope(message);
    if (scope) {
      this.scope = scope;
      return;
    }
    for (const [providerId, capture] of this.captures) {
      if (matchesImageCancellation(message, capture.command)) {
        this.captures.delete(providerId);
        this.listeners.forEach((listener) => listener(providerId));
        return;
      }
    }
    const command = parseImageCommand(message, this.scope, this.providers);
    if (!command || this.stopped || this.seenRequests.has(command.requestId)) return;
    this.seenRequests.add(command.requestId);
    if (this.seenRequests.size > 128) {
      const oldest = this.seenRequests.values().next().value;
      if (oldest) this.seenRequests.delete(oldest);
    }
    const providerId = command.provider.providerId;
    this.captures.delete(providerId);
    this.listeners.forEach((listener) => listener(providerId));
    if (command.command.operation === 'images.start')
      this.captures.set(providerId, { command, sequence: 0 });
    this.transport?.sendDiagnostic({
      diagnosticsVersion: 1,
      type: 'reply',
      tool: 'images',
      scope: command.scope,
      requestId: command.requestId,
      captureId: command.captureId,
      provider: command.provider,
      operation: command.command.operation,
      outcome: { status: 'ok', result: { kind: 'acknowledged' } },
    });
  }
  emit(providerId: ImageProvider['providerId'], event: ImageObservation): void {
    const capture = this.captures.get(providerId);
    if (!capture) return;
    const { command } = capture;
    if (
      !this.transport?.sendDiagnostic({
        diagnosticsVersion: 1,
        type: 'event',
        tool: 'images',
        scope: command.scope,
        provider: command.provider,
        requestId: command.requestId,
        captureId: command.captureId,
        eventId: createId(),
        sequence: capture.sequence++,
        observedAtUnixMs: Date.now(),
        event,
      })
    )
      this.dropped++;
  }
  disconnected(): void {
    this.captures.clear();
    this.listeners.forEach((listener) => listener());
  }
  disconnect(): void {
    this.stopped = true;
    this.disconnected();
    this.listeners.clear();
    this.transport?.disconnect();
    this.release?.();
  }
  getDroppedEventCount(): number {
    return this.dropped;
  }
}
