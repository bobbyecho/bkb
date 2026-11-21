import { createId } from '../types';
import { imageSourcePreview } from './privacy';
import type {
  ImageDimensions,
  ImagePreview,
  ImageObservation,
  ImageProvider,
  ImageSourceLocation,
} from '../../../protocol/src/image-provider';

export interface ImageEventSink {
  active(providerId: ImageProvider['providerId']): boolean;
  emit(providerId: ImageProvider['providerId'], event: ImageObservation): void;
  reportsByteProgress?(providerId: ImageProvider['providerId']): boolean;
  subscribe(listener: (providerId?: string) => void): () => void;
}
export class ImageLoadObserver {
  private load: { id: string; started: number } | undefined;
  private disposed = false;
  private displaySize: ImageDimensions | undefined;
  private readonly preview: ImagePreview;
  private readonly expectedUri: unknown;
  private unsubscribe: (() => void) | undefined;
  constructor(
    private readonly sink: ImageEventSink,
    private readonly providerId: ImageProvider['providerId'],
    private readonly instanceId: string,
    private readonly sourceRevision: number,
    source: unknown,
    private readonly sourceLocation?: ImageSourceLocation,
    private readonly now: () => number = () =>
      typeof performance !== 'undefined' ? performance.now() : Date.now(),
    private readonly thumbnail?: string,
    private readonly pixelRatio?: number,
  ) {
    this.preview = imageSourcePreview(source);
    try {
      this.expectedUri =
        typeof source === 'string'
          ? source
          : source && typeof source === 'object'
            ? (Object.getOwnPropertyDescriptor(source, 'uri')?.value as unknown)
            : undefined;
    } catch {
      this.expectedUri = undefined;
    }
  }
  mount(): void {
    this.disposed = false;
    this.unsubscribe?.();
    this.unsubscribe = this.sink.subscribe((providerId) => {
      if (!providerId || providerId === this.providerId) this.load = undefined;
    });
  }

  start(): void {
    if (this.disposed || !this.sink.active(this.providerId)) return;
    if (this.load) this.finish('incomplete', 'A new load started before completion');
    this.load = { id: createId(), started: this.now() };
    this.emit({
      kind: 'images.started',
      ...this.identity(),
      source: this.preview,
      ...(this.thumbnail &&
      this.thumbnail.length <= 8192 &&
      /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(this.thumbnail)
        ? { thumbnail: this.thumbnail }
        : {}),
      ...(this.sourceLocation ? { sourceLocation: this.sourceLocation } : {}),
    });
  }
  progress(loadedBytes: number, totalBytes?: number): void {
    if (this.sink.reportsByteProgress && !this.sink.reportsByteProgress(this.providerId)) return;
    if (
      !this.load ||
      !validCount(loadedBytes) ||
      (totalBytes !== undefined && (!validCount(totalBytes) || totalBytes < loadedBytes))
    )
      return;
    this.emit({
      kind: 'images.progress',
      ...this.identity(),
      loadedBytes,
      ...(totalBytes === undefined ? {} : { totalBytes }),
    });
  }
  matchesSource(uri: unknown): boolean {
    if (typeof uri !== 'string') return true;
    return typeof this.expectedUri !== 'string' || this.expectedUri === uri;
  }
  layout(size: ImageDimensions | undefined): void {
    if (size) this.displaySize = size;
  }
  succeed(naturalSize?: ImageDimensions, cache?: 'memory' | 'disk' | 'other'): void {
    if (!this.load) return;
    this.finish('succeeded', undefined, naturalSize, cache);
  }
  fail(): void {
    this.finish('failed', 'The image provider reported an error');
  }
  end(): void {
    this.finish('incomplete', 'Load ended without a success or error callback');
  }
  dispose(reason = 'Image instance unmounted'): void {
    if (this.disposed) return;
    this.finish('incomplete', reason);
    this.disposed = true;
    this.unsubscribe?.();
  }
  private identity() {
    return {
      instanceId: this.instanceId,
      sourceRevision: this.sourceRevision,
      loadId: this.load?.id ?? 'inactive',
    };
  }
  private finish(
    outcome: 'succeeded' | 'failed' | 'incomplete',
    reason?: string,
    naturalSize?: ImageDimensions,
    cache?: 'memory' | 'disk' | 'other',
  ): void {
    if (!this.load) return;
    const elapsed = Math.max(0, this.now() - this.load.started);
    const event: ImageObservation = {
      kind: 'images.finished',
      ...this.identity(),
      outcome,
      durationMs: Number.isFinite(elapsed) ? elapsed : 0,
      ...(reason ? { reason } : {}),
      ...(naturalSize ? { naturalSize } : {}),
      ...(this.displaySize ? { displaySize: this.displaySize } : {}),
      ...(this.pixelRatio &&
      Number.isFinite(this.pixelRatio) &&
      this.pixelRatio > 0 &&
      this.pixelRatio <= 8
        ? { pixelRatio: this.pixelRatio }
        : {}),
      ...(cache ? { cache } : {}),
    };
    this.load = undefined;
    this.emit(event);
  }
  private emit(event: ImageObservation): void {
    try {
      if (this.sink.active(this.providerId)) this.sink.emit(this.providerId, event);
    } catch {
      /* Diagnostics must not change application callbacks. */
    }
  }
}
function validCount(value: number): boolean {
  return (
    Number.isFinite(value) && Math.floor(value) === value && value >= 0 && value <= 9007199254740991
  );
}
