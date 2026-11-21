import { redactImageLabel } from '../../../protocol/src/image-source';
import type { ImageEvent, ImageLoad } from '@bkb/protocol/images-workbench';

export function acceptImageObservation(
  loads: ImageLoad[],
  event: ImageEvent,
  observedAt: number,
): boolean {
  const existing = loads.find((load) => load.id === event.loadId);
  if (event.kind === 'images.started') {
    if (existing) return false;
    const source =
      'text' in event.source
        ? safeImageLabel(event.source.text)
        : event.source.status === 'redacted'
          ? '[redacted]'
          : 'Unavailable source';
    for (const load of loads) {
      if (load.instanceId === event.instanceId && load.outcome === 'loading') {
        load.outcome = 'incomplete';
        load.reason = 'Image source changed or a new load replaced it';
      }
    }
    loads.push({
      id: event.loadId,
      instanceId: event.instanceId,
      sourceRevision: event.sourceRevision,
      source,
      startedAtUnixMs: observedAt,
      outcome: 'loading',
      ...(event.sourceLocation ? { sourceLocation: event.sourceLocation } : {}),
      ...(safeThumbnail(event.thumbnail) ? { thumbnail: event.thumbnail } : {}),
    });
    return true;
  }
  if (
    !existing ||
    existing.instanceId !== event.instanceId ||
    existing.sourceRevision !== event.sourceRevision ||
    existing.outcome !== 'loading'
  )
    return false;
  if (event.kind === 'images.progress') {
    if (existing.loadedBytes !== undefined && event.loadedBytes < existing.loadedBytes)
      return false;
    existing.loadedBytes = event.loadedBytes;
    if (event.totalBytes !== undefined) existing.totalBytes = event.totalBytes;
    return true;
  }
  existing.outcome = event.outcome;
  // Native error strings may contain signed URLs or request details.
  if (event.reason) existing.reason = safeImageLabel(event.reason);
  if (event.durationMs !== undefined) existing.durationMs = event.durationMs;
  if (event.naturalSize) existing.naturalSize = event.naturalSize;
  if (event.displaySize) existing.displaySize = event.displaySize;
  if (event.pixelRatio) existing.pixelRatio = event.pixelRatio;
  if (event.cache) existing.cache = event.cache;
  return true;
}
export const safeImageLabel = redactImageLabel;
export function finishOpenImageLoads(loads: ImageLoad[], reason: string): void {
  for (const load of loads)
    if (load.outcome === 'loading') {
      load.outcome = 'incomplete';
      load.reason = reason;
    }
}

function safeThumbnail(value: string | undefined): boolean {
  if (!value || value.length > 8192 || !value.startsWith('data:image/png;base64,')) return false;
  const bytes = Buffer.from(value.slice(22), 'base64');
  return (
    bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR' &&
    bytes.readUInt32BE(16) > 0 &&
    bytes.readUInt32BE(16) <= 256 &&
    bytes.readUInt32BE(20) > 0 &&
    bytes.readUInt32BE(20) <= 256 &&
    !bytes.includes(Buffer.from('acTL'))
  );
}
